/* Data Health Check — dhc-scan.js
 * Scan logic: discover the boards in scope, audit each board, build the snapshot.
 */
'use strict';

// Scan logic shared by the server (src/scan.js) and the standalone single file build.
// Pure with respect to storage and queues: callers pass in an API client, rules and a log function.





// Finds the boards in scope. Returns everything the scan needs apart from the items.
async function discoverBoards(client, sources, log) {
  const me = await fetchMe(client);
  log('info', `Authenticated as ${me.name} <${me.email}>, account ${me.account.name} (${me.account.slug}).`);
  log('warn', 'Boards are only returned if the user running the scan can see them. Private or shareable boards that user has not joined will be missing. Check the board list against the workspace.');

  const workspaces = [];
  const folders = {};
  const found = new Map();
  for (const wsId of sources.workspaceIds) {
    const ws = await fetchWorkspace(client, wsId);
    if (!ws) { log('error', `Workspace ${wsId} was not returned. Check the ID and that the user running the scan is a member of the workspace.`); continue; }
    workspaces.push({ id: String(ws.id), name: ws.name, kind: ws.kind });
    try { for (const f of await fetchFolders(client, wsId)) folders[String(f.id)] = f.name; }
    catch (e) { if (e.fatal) throw e; log('error', `Folders for workspace ${wsId} could not be read. Folder names will be missing.`, e.message); }
    const boards = await fetchBoardsInWorkspace(client, wsId, !!sources.includeInactive);
    log('info', `Workspace ${ws.name}: ${boards.length} boards.`);
    for (const b of boards) found.set(String(b.id), b);
  }
  const extra = sources.includeBoardIds.filter(id => !found.has(id));
  if (extra.length) {
    const more = await fetchBoardsByIds(client, extra);
    const got = new Set(more.map(b => String(b.id)));
    for (const b of more) found.set(String(b.id), b);
    for (const id of extra) if (!got.has(id)) log('error', `Added board ${id} was not returned. It was deleted, or the user running the scan cannot see it.`);
  }
  if (!sources.includeInactive) {
    const inactive = [...found.values()].filter(b => b.state && b.state !== 'active');
    for (const b of inactive) found.delete(String(b.id));
    if (inactive.length) log('info', `${inactive.length} archived or deleted boards were left out. Turn on the option on the Sources tab to include them.`);
  }
  if (!found.size) throw Object.assign(new Error('No boards were found for the configured sources. Check the Sources tab.'), { fatal: true });

  let users;
  try { users = await fetchUsers(client); }
  catch (e) { if (e.fatal) throw e; users = new Map(); log('error', 'Users could not be read. Owner names and active status will show as unknown.', e.message); }

  const catalog = [...found.values()].map(b => ({ id: String(b.id), name: b.name, type: b.type, workspaceId: b.workspace_id ? String(b.workspace_id) : null, folder: b.board_folder_id ? folders[String(b.board_folder_id)] || null : null, items: b.items_count == null ? null : b.items_count, excluded: sources.excludeBoardIds.includes(String(b.id)) }));
  const inScope = [...found.values()].filter(b => !sources.excludeBoardIds.includes(String(b.id)));
  log('info', `${found.size} boards found, ${inScope.length} in scope after exclusions.`);
  const boardList = inScope.map(b => ({ ...b, includeInactive: !!sources.includeInactive, folderName: b.board_folder_id ? folders[String(b.board_folder_id)] || null : null }));
  return { me: { id: me.id, name: me.name, slug: me.account.slug, account: me.account.name }, workspaces, catalog, sources, boardList, users: [...users.values()] };
}

// Audits one board. Returns { result, outcome } where outcome is ok, partial or failed.
async function scanBoard({ board, client, userMap, rules, log, position }) {
  const base = { id: String(board.id), name: board.name, type: board.type, workspaceId: board.workspace_id ? String(board.workspace_id) : null, folder: board.folderName || null };
  if (board.type === 'document') {
    return { outcome: 'ok', result: { board: { ...base, items: 0, status: 'Skipped (workdoc)', groups: 0, emptyGroups: 0, columns: 0, unusedColumns: 0, ownerColumn: null, peopleColumns: [], boardOwners: [], stale: 0, isLog: false, errorRows: 0 }, columns: [], items: [] } };
  }
  try {
    const fetched = await fetchBoardItems(client, board, SCAN.itemsPageSize, log, !!board.includeInactive);
    if (!board.includeInactive) {
      // Second layer: items in an archived or deleted group, and any item that is not active, never reach the checks.
      const deadGroups = new Set((board.groups || []).filter(g => g && (g.archived || g.deleted)).map(g => String(g.id)));
      const before = fetched.items.length;
      fetched.items = fetched.items.filter(i => i && (!i.state || i.state === 'active') && !(i.group && deadGroups.has(String(i.group.id))));
      if (fetched.items.length < before) log('info', `Board '${board.name}': ${before - fetched.items.length} items in archived or deleted groups, or not active, were left out.`);
    }
    const res = analyseBoard(board, fetched.items, { rules, userMap, nowMs: Date.now() });
    Object.assign(res.board, { folder: base.folder, status: fetched.partial ? 'PARTIAL' : 'OK', pages: fetched.pages });
    log('info', `Board ${position.idx + 1}/${position.total} '${board.name}': ${res.board.items} items, ${res.items.filter(i => i.f.length).length} with issues.`);
    return { outcome: fetched.partial ? 'partial' : 'ok', result: res };
  } catch (e) {
    if (e.fatal) throw e;
    log('error', `Board '${board.name}' (${board.id}) could not be audited and was skipped.`, e.message);
    return { outcome: 'failed', result: { board: { ...base, items: 0, status: 'FAILED', error: String(e.message).slice(0, 1200), groups: 0, emptyGroups: 0, columns: (board.columns || []).length, unusedColumns: 0, ownerColumn: null, peopleColumns: [], boardOwners: [], stale: 0, isLog: false, errorRows: 0 }, columns: [], items: [] } };
  }
}

const normName = s => String(s || '').replace(/^subitems of /i, '').toLowerCase().replace(/[^\p{L}\p{Nd}]/gu, '');

function buildSnapshot({ results, ctx, rules, state }) {
  const userMap = ctx.userMap;
  const boards = results.map(r => r.board);
  const itemOwner = new Map(); // item id -> owner ids from the owner column
  for (const r of results) for (const it of r.items) if (it.o.length) itemOwner.set(it.id, it.o);

  const owners = {};
  const nameOf = key => {
    if (key === 'unassigned') return { name: 'Unassigned', kind: 'none' };
    if (key.startsWith('team:')) return { name: `Team ${key.slice(5)}`, kind: 'team' };
    const u = userMap.get(key);
    return u ? { name: u.name, email: u.email, active: u.enabled, kind: 'user' } : { name: `Unknown user ${key}`, active: false, kind: 'user' };
  };
  const ownerTotals = {};
  const addTotal = (key, boardId, src) => {
    const t = (ownerTotals[key] ||= { items: 0, boards: new Set(), src: {} });
    t.items++; t.boards.add(boardId); t.src[src] = (t.src[src] || 0) + 1;
    if (!owners[key]) owners[key] = nameOf(key);
  };

  const flagged = [];
  for (const r of results) {
    const b = r.board;
    const boardOwnerIds = (b.boardOwners || []).map(o => o.id);
    for (const it of r.items) {
      let keys = it.o, src = 'column';
      if (!keys.length && it.p && itemOwner.has(it.p)) { keys = itemOwner.get(it.p); src = 'parent'; }
      if (!keys.length && boardOwnerIds.length === 1) { keys = boardOwnerIds; src = 'board'; }
      if (!keys.length && it.c) { keys = [it.c]; src = 'creator'; }
      if (!keys.length) { keys = ['unassigned']; src = 'none'; }
      for (const k of keys) addTotal(k, b.id, src);
      if (it.f.length) flagged.push({ b: b.id, i: it.id, n: it.n, g: it.g, o: keys, os: src, c: it.c, u: it.u, f: it.f });
    }
  }
  for (const [k, t] of Object.entries(ownerTotals)) ownerTotals[k] = { items: t.items, boards: t.boards.size, src: t.src };

  // Board level hygiene
  const dupNames = new Map();
  for (const b of boards) { const k = normName(b.name); if (k) (dupNames.get(k) || dupNames.set(k, []).get(k)).push(b.id); }
  for (const b of boards) {
    const h = [];
    if (b.status === 'OK' && b.items === 0 && b.type !== 'document') h.push('Empty board');
    if (TEST_NAME_PATTERN.test(b.name)) h.push('Test or copy name');
    if ((dupNames.get(normName(b.name)) || []).length > 1) h.push(`Name shared by ${dupNames.get(normName(b.name)).length} boards`);
    if (!b.folder && b.type === 'board') h.push('No folder');
    if (b.unusedColumns) h.push(`${b.unusedColumns} unused columns`);
    if (b.emptyGroups) h.push(`${b.emptyGroups} empty groups`);
    if (b.type === 'board' && b.items > 0 && !b.ownerColumn) h.push('No people column');
    if (b.isLog && b.errorRows) h.push(`${b.errorRows} error rows`);
    b.hygiene = h;
  }

  const columns = results.flatMap(r => r.columns.map(c => ({ b: r.board.id, ...c })));
  const sev = { rule: 0, auto: 0, suggested: 0 };
  const byType = {};
  for (const it of flagged) for (const f of it.f) { sev[f.s] = (sev[f.s] || 0) + 1; byType[f.t] = (byType[f.t] || 0) + 1; }

  return {
    version: 1,
    generatedAt: new Date().toISOString(),
    scanId: state.id, trigger: state.trigger, durationSec: Math.round((Date.now() - new Date(state.startedAt).getTime()) / 1000), apiCalls: state.apiCalls,
    account: ctx.me, workspaces: ctx.workspaces, sources: ctx.sources,
    rules: { suggestThreshold: rules.suggestThreshold, suggestMinItems: rules.suggestMinItems, outlierMinN: rules.outlierMinN, iqrMultiplier: rules.iqrMultiplier, staleDays: rules.staleDays, logBoardIds: rules.logBoardIds, requiredColumns: rules.requiredColumns, ignoreColumns: rules.ignoreColumns, keyColumns: rules.keyColumns, ownerColumns: rules.ownerColumns },
    totals: {
      boards: boards.length, boardsFailed: boards.filter(b => b.status === 'FAILED').length, boardsPartial: boards.filter(b => b.status === 'PARTIAL').length,
      items: boards.reduce((a, b) => a + b.items, 0), itemsFlagged: flagged.length, users: userMap.size, deactivatedUsers: [...userMap.values()].filter(u => u.enabled === false).length,
      issuesBySeverity: sev, issuesByType: byType
    },
    catalog: ctx.catalog, boards, columns, owners, ownerTotals, items: flagged,
    log: state.log
  };
}
