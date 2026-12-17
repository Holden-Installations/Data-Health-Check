/* Data Health Check — dhc-access.js
 * Access (RBAC): reads who is on each board, compares it with the role matrix, plans and applies corrections.
 * Needs API version 2026-10 or later, the boards:write scope and a plan with board roles.
 */
'use strict';

// ===== Access (RBAC) =====================================================================
// Roles are mapped to people inside this app. Each role has a level per board type (the matrix):
// green is read and write (board role contributor), amber is read only (viewer) and red is no access
// (not on the board). People get the highest level of their roles. monday's API lists who is on a board
// but not their role, so a role level is known only after this app has set it. The board role API needs
// API version 2026-10 or later, the boards:write scope and a plan that has board roles.

const RBAC_API_VERSION = '2026-10';
const LEVEL = { G: { label: 'Read and write', role: 'contributor' }, A: { label: 'Read only', role: 'viewer' }, R: { label: 'No access', role: null } };
const RANK = { G: 3, A: 2, R: 1 };
const rbacListeners = [];
let rbacProgress = null;
let rbacBusy = false;

function rbacEmit() { const s = rbacProgress ? { ...rbacProgress } : null; rbacListeners.forEach(fn => { try { fn(s); } catch (e) { /* ignore */ } }); }
const idOk = v => asId(v);
// A person with only an email address on their account is shown as Firstname Lastname.
function niceName(name) {
  const n = String(name == null ? '' : name).trim();
  if (!n.includes('@')) return n;
  const parts = n.split('@')[0].split(/[._+\-\s]+/).filter(Boolean);
  if (!parts.length) return n;
  return parts.map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
}
const rnorm = s => String(s == null ? '' : s).toLowerCase().replace(/[^\p{L}\p{Nd}]/gu, '');

function rbacDefault() { return JSON.parse(JSON.stringify(window.DQ_RBAC)); }   // a fresh copy each call, as before
function rbacBlankCfg() {
  const d = rbacDefault();
  return { source: d.source, matrix: { roles: d.roles, boards: d.boards, cells: d.cells }, mapping: { boardIds: {} }, roleMembers: {}, exempt: [], removeNoRole: false, overrides: [], applied: {}, updatedAt: null };
}
async function rbacGetCfg() {
  const c = await kvGet('rbac:cfg');
  if (!c) return rbacBlankCfg();
  c.mapping = c.mapping || {}; c.mapping.boardIds = c.mapping.boardIds || {};
  c.roleMembers = c.roleMembers || {}; c.exempt = c.exempt || []; c.removeNoRole = !!c.removeNoRole;
  c.overrides = c.overrides || []; c.applied = c.applied || {};
  // Keep the saved levels but follow the current board type order and groups, for example Tenders under Commercial.
  const defaults = rbacDefault().boards;
  const oldKeys = c.matrix.boards.map(b => b.key);
  const merged = defaults.map(dflt => { const old = c.matrix.boards.find(x => x.key === dflt.key); return { ...(old || {}), ...dflt }; });
  for (const old of c.matrix.boards) if (!defaults.some(x => x.key === old.key)) merged.push(old);
  if (merged.map(b => b.key).join() !== oldKeys.join() || merged.some((b, i) => b.group !== (c.matrix.boards.find(x => x.key === b.key) || {}).group)) {
    for (const r of Object.keys(c.matrix.cells)) { const row = c.matrix.cells[r]; c.matrix.cells[r] = merged.map(b => { const i = oldKeys.indexOf(b.key); return i >= 0 ? row[i] : 'R'; }).join(''); }
    c.matrix.boards = merged;
  }
  for (const b of c.matrix.boards) { const dflt = defaults.find(x => x.key === b.key); if (dflt && dflt.note && !b.note) b.note = dflt.note; }
  return c;
}
async function rbacSaveCfg(cfg) { cfg.updatedAt = new Date().toISOString(); await kvSet('rbac:cfg', cfg); }

// ---- board types ---------------------------------------------------------------------------
function autoMap(cfg, catalog) {
  const out = { boardIds: { ...cfg.mapping.boardIds } };
  const boards = catalog.filter(b => b.type === 'board' || !b.type);
  for (const b of cfg.matrix.boards) {
    if ((out.boardIds[b.key] || []).length) continue;
    const rules = [
      x => rnorm(x.name) === rnorm(`${b.group}${b.name}`),
      x => rnorm(x.name) === rnorm(b.name),
      x => rnorm(String(x.name).split('|').pop()) === rnorm(b.name)
    ];
    for (const rule of rules) {
      const m = boards.filter(rule);
      if (m.length) { out.boardIds[b.key] = m.map(x => String(x.id)); break; }
    }
    if (b.name === 'Programme Template') {
      const ids = new Set(out.boardIds[b.key] || []);
      boards.filter(x => /^\d{4}-\d+\s*\|/.test(String(x.name))).forEach(x => ids.add(String(x.id)));
      if (ids.size) out.boardIds[b.key] = [...ids];
    }
  }
  return out;
}

// ---- reading ---------------------------------------------------------------------------
async function rbacFetchCatalog(client, workspaceIds) {
  const out = [];
  for (const ws of workspaceIds) {
    for (let page = 1; page <= 50; page++) {
      const d = await client.query(`query { boards(workspace_ids: [${idOk(ws)}], state: active, limit: 25, page: ${page}) { id name type state board_kind board_folder_id } }`, {}, `Boards page ${page} (workspace ${ws})`);
      const batch = (d.boards || []).filter(Boolean);
      for (const b of batch) if (b.state && b.state !== 'active') (out.inactive = out.inactive || []).push(String(b.id));
      out.push(...batch.filter(b => !b.state || b.state === 'active').map(b => ({ id: String(b.id), name: b.name, type: b.type, kind: b.board_kind })));
      if (batch.length < 25) break;
    }
  }
  return out;
}
async function rbacFetchTeams(client) {
  const r = await client.variants(['query { teams { id name users { id name } } }', 'query { teams { id name } }'], 'Teams');
  return (r.data.teams || []).filter(Boolean).map(t => ({ id: String(t.id), name: t.name, users: (t.users || []).filter(Boolean).map(u => ({ id: String(u.id), name: niceName(u.name) })) }));
}
async function rbacFetchUsers(client) {
  const out = [];
  for (let page = 1; page <= 20; page++) {
    const r = await client.variants([`query { users(limit: 200, page: ${page}) { id name email } }`, `query { users(limit: 200, page: ${page}) { id name } }`], `Users page ${page}`);
    const batch = (r.data.users || []).filter(Boolean);
    out.push(...batch.map(u => ({ id: String(u.id), name: niceName(u.name), email: u.email || null })));
    if (batch.length < 200) break;
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}
async function rbacFetchAccess(client, boardIds, onStep) {
  const out = {};
  const ids = [...new Set(boardIds.map(String))];
  for (let i = 0; i < ids.length; i += 8) {
    const slice = ids.slice(i, i + 8).map(idOk).join(', ');
    const full = `query { boards(ids: [${slice}], state: all, limit: 25) { id name state board_kind permissions owners { id name } subscribers { id name } team_owners { id name } team_subscribers { id name } } }`;
    const lean = `query { boards(ids: [${slice}], state: all, limit: 25) { id name state board_kind owners { id name } subscribers { id name } team_owners { id name } team_subscribers { id name } } }`;
    const r = await client.variants([full, lean], `Board access (${slice})`);
    for (const b of (r.data.boards || []).filter(x => x && (!x.state || x.state === 'active'))) {
      const pick = a => (a || []).filter(Boolean).map(x => ({ id: String(x.id), name: niceName(x.name) }));
      out[String(b.id)] = { id: String(b.id), name: b.name, kind: b.board_kind, permissions: b.permissions || null, owners: pick(b.owners), subscribers: pick(b.subscribers), teamOwners: pick(b.team_owners), teamSubscribers: pick(b.team_subscribers) };
    }
    if (onStep) onStep(Math.min(ids.length, i + 8));
  }
  return out;
}

async function rbacRefresh(boardIdsOnly) {
  if (rbacBusy) throw new Error('An access refresh or change is already running in this window.');
  rbacBusy = true;
  const logs = [];
  const log = (level, msg, detail) => logs.push({ t: new Date().toISOString(), level, msg, detail });
  rbacProgress = { kind: 'refresh', status: 'running', label: 'Reading the board list', done: 0, total: 4, errors: [] };
  rbacEmit();
  try {
    const client = makeClient(log, 6, RBAC_API_VERSION);
    const cfg = await rbacGetCfg();
    const prev = (await getBlob('rbac:access')) || { boards: {}, teams: [], users: [], catalog: [] };
    let catalog = prev.catalog, teams = prev.teams, users = prev.users || [];
    if (!boardIdsOnly) {
      const sources = await getSources();
      catalog = await rbacFetchCatalog(client, sources.workspaceIds);
      rbacProgress = { ...rbacProgress, label: 'Reading people and teams', done: 1 }; rbacEmit();
      try { users = await rbacFetchUsers(client); }
      catch (e) { if (e.fatal) throw e; rbacProgress.errors.push(`People could not be read: ${e.message.split('\n')[0]}`); log('error', 'People could not be read.', e.message); }
      try { teams = await rbacFetchTeams(client); }
      catch (e) { if (e.fatal) throw e; teams = []; log('warn', 'Teams could not be read. People who reach a board through a team will show as direct members.', e.message); }
      const live = new Set(catalog.map(c => String(c.id)));
      for (const k of Object.keys(cfg.mapping.boardIds)) { cfg.mapping.boardIds[k] = cfg.mapping.boardIds[k].filter(id => live.has(String(id))); if (!cfg.mapping.boardIds[k].length) delete cfg.mapping.boardIds[k]; }
      cfg.mapping = autoMap(cfg, catalog);
      await rbacSaveCfg(cfg);
    }
    const wanted = boardIdsOnly || [...new Set(Object.values(cfg.mapping.boardIds).flat())];
    const total = 2 + wanted.length;
    rbacProgress = { ...rbacProgress, label: `Reading access on ${wanted.length} boards`, done: 2, total }; rbacEmit();
    const fresh = await rbacFetchAccess(client, wanted, n => { rbacProgress = { ...rbacProgress, label: `Reading access: ${n} of ${wanted.length} boards`, done: 2 + n, total }; rbacEmit(); });
    for (const id of wanted.filter(id => !fresh[id])) rbacProgress.errors.push(`Board ${id} was not returned. It may be deleted or you may not be able to see it.`);
    const access = { at: new Date().toISOString(), by: ctx.userName, boards: { ...(boardIdsOnly ? prev.boards : {}), ...fresh }, teams, users, catalog, errors: rbacProgress.errors };
    await putBlob('rbac:access', access);
    rbacProgress = { kind: 'refresh', status: 'done', label: 'Access read', done: total, total, errors: rbacProgress.errors };
    return access;
  } catch (e) {
    rbacProgress = { kind: 'refresh', status: 'failed', label: 'Access refresh failed', done: 0, total: 4, errors: [e.message] };
    throw e;
  } finally { rbacBusy = false; rbacEmit(); }
}

// ---- assessment: expected access against actual access, per person and board ---------------
function personRoles(cfg, userId) { return cfg.matrix.roles.filter(r => (cfg.roleMembers[r.id] || []).includes(String(userId))); }
function bestLevel(cfg, roles, boardKey) {
  const i = cfg.matrix.boards.findIndex(b => b.key === boardKey);
  let best = null;
  for (const r of roles) { const l = cfg.matrix.cells[r.id][i]; if (!best || RANK[l] > RANK[best]) best = l; }
  return best;
}
const ISSUE = new Set(['missing', 'excess', 'wrong']);
const SEVERITY = { missing: 6, excess: 6, wrong: 6, unverified: 5, owner: 4, outside: 3, ok: 2, none: 1 };

function rbacAssess(cfg, access) {
  const users = new Map((access.users || []).map(u => [u.id, { ...u, name: niceName(u.name) }]));
  for (const t of access.teams || []) for (const u of t.users || []) if (!users.has(u.id)) users.set(u.id, { ...u, name: niceName(u.name) });
  for (const b of Object.values(access.boards)) for (const u of [...b.subscribers, ...b.owners]) if (!users.has(u.id)) users.set(u.id, { ...u, name: niceName(u.name) });
  const keyOf = {};
  for (const [key, ids] of Object.entries(cfg.mapping.boardIds)) for (const id of ids) keyOf[id] = key;
  const boardIds = Object.keys(keyOf).filter(id => access.boards[id]);
  const include = new Set();
  for (const ids of Object.values(cfg.roleMembers)) ids.forEach(id => include.add(String(id)));
  for (const id of boardIds) for (const u of [...access.boards[id].subscribers, ...access.boards[id].owners]) include.add(u.id);
  const totals = { missing: 0, excess: 0, wrong: 0, unverified: 0, owner: 0, outside: 0 };
  const byKey = {};
  const people = [];
  for (const uid of include) {
    const u = users.get(uid) || { id: uid, name: `User ${uid}` };
    const roles = personRoles(cfg, uid);
    const exempt = cfg.exempt.includes(uid);
    const counts = { missing: 0, excess: 0, wrong: 0, unverified: 0, owner: 0, outside: 0, ok: 0, none: 0 };
    const cells = {};
    for (const id of boardIds) {
      const live = access.boards[id], key = keyOf[id];
      const ov = cfg.overrides.find(o => o.userId === uid && o.boardId === id);
      const exp = ov ? ov.level : (roles.length ? bestLevel(cfg, roles, key) : null);
      const owner = live.owners.some(x => x.id === uid);
      const member = owner || live.subscribers.some(x => x.id === uid);
      const viaTeam = owner ? [] : (access.teams || []).filter(t => (t.users || []).some(x => x.id === uid)).filter(t => live.teamSubscribers.some(x => x.id === t.id) || live.teamOwners.some(x => x.id === t.id)).map(t => t.name);
      const applied = cfg.applied[`user:${uid}|${id}`] || null;
      let status;
      if (owner) status = 'owner';
      else if (exp == null) status = member ? 'outside' : 'none';
      else if (exp === 'R') status = member ? 'excess' : 'none';
      else if (!member) status = 'missing';
      else if (applied === exp) status = 'ok';
      else if (applied && applied !== 'R') status = 'wrong';
      else status = 'unverified';
      counts[status]++;
      cells[id] = { key, exp, owner, member, via: viaTeam, applied, status, override: !!ov };
    }
    const keyStatus = {};
    for (const id of boardIds) { const c = cells[id]; const cur = keyStatus[c.key]; if (!cur || SEVERITY[c.status] > SEVERITY[cur.status]) keyStatus[c.key] = { status: c.status, exp: c.exp, boardId: id }; }
    for (const k of ['missing', 'excess', 'wrong', 'unverified', 'owner', 'outside']) if (!exempt || k === 'unverified' || k === 'owner') totals[k] += counts[k];
    if (!exempt) for (const [k, v] of Object.entries(keyStatus)) if (ISSUE.has(v.status)) byKey[k] = (byKey[k] || 0) + 1;
    people.push({ id: uid, name: u.name, email: u.email || null, roles: roles.map(r => r.id), exempt, counts, cells, keyStatus });
  }
  people.sort((a, b) => a.name.localeCompare(b.name));
  return { people, totals, byKey, boardIds };
}

// ---- planning ----------------------------------------------------------------------------
// opts: { mode: 'full' | 'issues', cells: [{ roleId, boardKey, level }], overrides: [{ userId, boardId, level | 'clear' }], users: [id], boardIds: [id] }
function rbacApplyEdits(cfg, opts) {
  const c = JSON.parse(JSON.stringify(cfg));
  for (const ch of opts.cells || []) {
    const i = c.matrix.boards.findIndex(b => b.key === ch.boardKey);
    if (i < 0 || !LEVEL[ch.level] || !c.matrix.cells[ch.roleId]) continue;
    const row = c.matrix.cells[ch.roleId].split(''); row[i] = ch.level; c.matrix.cells[ch.roleId] = row.join('');
  }
  for (const ov of opts.overrides || []) {
    c.overrides = c.overrides.filter(o => !(o.userId === String(ov.userId) && o.boardId === String(ov.boardId)));
    if (ov.level !== 'clear' && LEVEL[ov.level]) c.overrides.push({ userId: String(ov.userId), boardId: String(ov.boardId), level: ov.level });
  }
  return c;
}
function nameList(names) { return names.length <= 4 ? names.join(', ') : `${names.slice(0, 4).join(', ')} and ${names.length - 4} more`; }

function rbacPlan(cfg, access, opts) {
  const cfgX = rbacApplyEdits(cfg, opts);
  const assess = rbacAssess(cfgX, access);
  const warnings = [];
  const boardName = id => (access.boards[id] && access.boards[id].name) || `board ${id}`;
  const roleIdsInCells = new Set((opts.cells || []).map(c => c.roleId));
  const keysInCells = new Set((opts.cells || []).map(c => c.boardKey));
  let targetIds = opts.users ? new Set(opts.users.map(String)) : null;
  if (!targetIds && roleIdsInCells.size) { targetIds = new Set(); for (const r of roleIdsInCells) (cfgX.roleMembers[r] || []).forEach(u => targetIds.add(String(u))); }
  if (!opts.users && !roleIdsInCells.size && (opts.overrides || []).length) targetIds = new Set(opts.overrides.map(o => String(o.userId)));
  let boardFilter = opts.boardIds ? new Set(opts.boardIds.map(String)) : null;
  if (!boardFilter && keysInCells.size) { boardFilter = new Set(); for (const k of keysInCells) (cfgX.mapping.boardIds[k] || []).forEach(id => boardFilter.add(String(id))); }
  if (!boardFilter && !keysInCells.size && (opts.overrides || []).length) boardFilter = new Set(opts.overrides.map(o => String(o.boardId)));
  const explicitUsers = !!opts.users;
  const adds = {}, roles = {}, removes = {};
  const noteOwner = new Set(), noteTeam = new Set();
  for (const p of assess.people) {
    if (targetIds && !targetIds.has(p.id)) continue;
    if (!explicitUsers && p.exempt) continue;
    for (const [id, c] of Object.entries(p.cells)) {
      if (boardFilter && !boardFilter.has(id)) continue;
      const put = (map, key, uid) => { (map[key] = map[key] || new Set()).add(uid); };
      if (c.status === 'owner') { noteOwner.add(p.name); continue; }
      if (c.status === 'excess' || (c.status === 'outside' && cfgX.removeNoRole && !targetIds)) {
        if (String(p.id) === String(opts.currentUserId)) { warnings.push(`${p.name} is you, so your own access to ${boardName(id)} is left as it is.`); continue; }
        if (c.via.length) { noteTeam.add(`${p.name} (team ${c.via.join(', ')})`); continue; }
        put(removes, id, p.id);
        continue;
      }
      if (!c.exp || c.exp === 'R') continue;
      const lvl = c.exp;
      if (c.status === 'missing') { put(adds, id, p.id); put(roles, `${id}|${lvl}`, p.id); }
      else if (c.status === 'wrong' || c.status === 'unverified' || (c.status === 'ok' && opts.mode !== 'issues')) put(roles, `${id}|${lvl}`, p.id);
    }
  }
  const people = new Map(assess.people.map(p => [p.id, p.name]));
  const ops = [];
  const chunk = (arr, n) => { const out = []; for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n)); return out; };
  const boardsInOrder = [...new Set([...Object.keys(adds), ...Object.keys(roles).map(k => k.split('|')[0]), ...Object.keys(removes)])];
  const who = ids => `${ids.length} ${ids.length === 1 ? 'person' : 'people'}`;
  for (const id of boardsInOrder) {
    if (adds[id]) for (const ids of chunk([...adds[id]], 100)) ops.push({ type: 'add_users', boardId: id, userIds: ids, text: `Add ${who(ids)} to ${boardName(id)}: ${nameList(ids.map(u => people.get(u)))}` });
    for (const lvl of ['G', 'A']) { const set = roles[`${id}|${lvl}`]; if (set) for (const ids of chunk([...set], 100)) ops.push({ type: 'set_users_role', boardId: id, role: LEVEL[lvl].role, level: lvl, userIds: ids, text: `Set ${who(ids)} on ${boardName(id)} to ${LEVEL[lvl].label.toLowerCase()} (${LEVEL[lvl].role}): ${nameList(ids.map(u => people.get(u)))}` }); }
    if (removes[id]) for (const ids of chunk([...removes[id]], 100)) ops.push({ type: 'remove_users', boardId: id, userIds: ids, text: `Remove ${who(ids)} from ${boardName(id)}: ${nameList(ids.map(u => people.get(u)))}` });
  }
  if (noteOwner.size) warnings.push(`Board owners keep full rights and are not changed: ${nameList([...noteOwner])}. Change ownership in monday if an owner should have less.`);
  if (noteTeam.size) warnings.push(`These people reach some boards through a team, so removing them directly would not block them: ${nameList([...noteTeam])}.`);
  const count = t => ops.filter(o => o.type === t).reduce((a, o) => a + o.userIds.length, 0);
  const touched = new Set(ops.flatMap(o => o.userIds));
  return { ops, warnings: [...new Set(warnings)], summary: { added: count('add_users'), roles: count('set_users_role'), removed: count('remove_users'), people: touched.size, boards: new Set(ops.map(o => o.boardId)).size, requirements: (opts.cells || []).length, exceptions: (opts.overrides || []).length } };
}

// ---- applying --------------------------------------------------------------------------
function opMutation(op) {
  const b = idOk(op.boardId), ids = op.userIds.map(idOk).join(', ');
  switch (op.type) {
    case 'add_users': return `mutation { add_users_to_board(board_id: ${b}, user_ids: [${ids}], kind: subscriber) { id } }`;
    case 'remove_users': return `mutation { delete_subscribers_from_board(board_id: ${b}, user_ids: [${ids}]) { id } }`;
    case 'set_users_role': return `mutation { update_users_board_role(board_id: ${b}, user_ids: [${ids}], role_name: ${op.role}) { successful_user_ids failed_users { user_id error } } }`;
    default: throw new Error(`Unknown change type ${op.type}`);
  }
}
// Returns the people that failed with their messages. Throws when the whole call fails.
async function runOp(client, op) {
  if (op.role && !['contributor', 'viewer', 'editor'].includes(op.role)) throw new Error(`Role ${op.role} is not allowed.`);
  const d = await client.query(opMutation(op), {}, op.text);
  const failed = (d.update_users_board_role && d.update_users_board_role.failed_users) || [];
  return failed.map(f => ({ id: String(f.user_id), error: f.error }));
}

async function rbacApply(opts) {
  if (rbacBusy) throw new Error('An access refresh or change is already running in this window.');
  const cfg0 = await rbacGetCfg();
  const access = await getBlob('rbac:access');
  if (!access) throw new Error('Read access from monday before applying changes.');
  const plan = rbacPlan(cfg0, access, { ...opts, currentUserId: ctx.userId });
  const stamp = () => new Date().toISOString();
  // Requirements and exceptions are saved first, so the app always holds what was asked for.
  const cfg = rbacApplyEdits(cfg0, opts);
  const logEntries = [];
  for (const ch of opts.cells || []) { const r = cfg.matrix.roles.find(x => x.id === ch.roleId), b = cfg.matrix.boards.find(x => x.key === ch.boardKey); logEntries.push({ t: stamp(), by: ctx.userName, change: `Requirement: ${r ? r.name : ch.roleId} on ${b ? b.name : ch.boardKey} is now ${LEVEL[ch.level].label.toLowerCase()}`, ok: true, error: null }); }
  for (const ov of opts.overrides || []) logEntries.push({ t: stamp(), by: ctx.userName, change: ov.level === 'clear' ? `Exception cleared for user ${ov.userId} on board ${ov.boardId}` : `Exception: user ${ov.userId} on board ${ov.boardId} is ${LEVEL[ov.level].label.toLowerCase()}`, ok: true, error: null });
  if (logEntries.length) { await rbacSaveCfg(cfg); const old = (await kvGet('rbac:log')) || { entries: [] }; await kvSet('rbac:log', { entries: logEntries.concat(old.entries).slice(0, 500) }); }
  if (!plan.ops.length) return { started: false, saved: logEntries.length > 0, reason: logEntries.length ? 'The requirement is saved. No changes were needed in monday.' : 'Nothing needs to change in monday.', plan };
  rbacBusy = true;
  rbacProgress = { kind: 'apply', status: 'running', label: 'Applying changes', done: 0, total: plan.ops.length, current: null, errors: [], results: [] };
  rbacEmit();
  (async () => {
    const client = makeClient(() => {}, 6, RBAC_API_VERSION);
    const results = [];
    const applied = {};
    try {
      for (const op of plan.ops) {
        rbacProgress = { ...rbacProgress, current: op.text }; rbacEmit();
        try {
          const failed = await runOp(client, op);
          const failedIds = new Set(failed.map(f => f.id));
          for (const uid of op.userIds) if (!failedIds.has(uid)) applied[`user:${uid}|${op.boardId}`] = op.type === 'remove_users' ? 'R' : (op.level || null);
          if (failed.length) { const msg = `monday could not change ${failed.length} of ${op.userIds.length} people: ${failed.map(f => `user ${f.id}: ${f.error}`).join('; ')}.\nA role can only be set on someone who is already on the board. Board roles also need a plan that includes them.`; results.push({ op, ok: false, error: msg }); rbacProgress.errors.push(`${op.text}: ${msg.split('\n')[0]}`); }
          else results.push({ op, ok: true });
        } catch (e) { results.push({ op, ok: false, error: e.message }); rbacProgress.errors.push(`${op.text}: ${e.message.split('\n')[0]}`); }
        rbacProgress = { ...rbacProgress, done: rbacProgress.done + 1, results: results.map(r => ({ text: r.op.text, ok: r.ok, error: r.error })) }; rbacEmit();
      }
      const cfg2 = await rbacGetCfg();
      for (const [k, v] of Object.entries(applied)) { if (v == null) continue; cfg2.applied[k] = v; }
      await rbacSaveCfg(cfg2);
      const old = (await kvGet('rbac:log')) || { entries: [] };
      const entries = results.map(r => ({ t: stamp(), by: ctx.userName, change: r.op.text, ok: r.ok, error: r.ok ? null : r.error })).concat(old.entries).slice(0, 500);
      await kvSet('rbac:log', { entries });
      rbacBusy = false;
      try { await rbacRefresh([...new Set(plan.ops.map(o => o.boardId))]); } catch (e) { rbacProgress.errors.push(`Access could not be re-read after the changes: ${e.message.split('\n')[0]}`); }
      const failedOps = results.filter(r => !r.ok).length;
      rbacProgress = { kind: 'apply', status: failedOps ? 'failed' : 'done', label: failedOps ? `${failedOps} of ${results.length} changes failed` : 'All changes applied', done: results.length, total: results.length, errors: rbacProgress.errors, results: results.map(r => ({ text: r.op.text, ok: r.ok, error: r.error })) };
    } catch (e) {
      rbacProgress = { kind: 'apply', status: 'failed', label: 'Changes stopped by an unexpected error', done: rbacProgress.done, total: plan.ops.length, errors: [e.message], results: results.map(r => ({ text: r.op.text, ok: r.ok, error: r.error })) };
    } finally { rbacBusy = false; rbacEmit(); }
  })();
  return { started: true, total: plan.ops.length, plan };
}

// ---- demo data -------------------------------------------------------------------------
function rbacDemoAccess(cfg) {
  const names = ['Alice Admin', 'Bob Builder', 'Cara Creator', 'Dan Default', 'Erin Estimator', 'Frank Foreman'];
  const users = names.map((n, i) => ({ id: String(500 + i), name: n, email: `${n.split(' ')[0].toLowerCase()}@example.ie` }));
  cfg.roleMembers = { r01: ['500'], r03: ['501', '505'], r04: ['502'], r05: ['503'], r09: ['504'] };
  const boards = {}, catalog = [];
  cfg.matrix.boards.forEach((b, bi) => {
    const id = String(9000 + bi);
    catalog.push({ id, name: `${b.group} | ${b.name}`, type: 'board', kind: 'private' });
    const subs = [];
    for (const [rid, uids] of Object.entries(cfg.roleMembers)) { const lvl = cfg.matrix.cells[rid][bi]; if (lvl !== 'R') uids.forEach(u => subs.push(users.find(x => x.id === u))); }
    if ((bi % 7) === 2) subs.push(users[3]);
    const uniq = [...new Map(subs.map(u => [u.id, u])).values()].filter((u, i) => !(bi % 5 === 1 && i === 1));
    boards[id] = { id, name: `${b.group} | ${b.name}`, kind: 'private', permissions: 'everyone', owners: [{ id: '1', name: 'Demo owner' }], subscribers: [{ id: '1', name: 'Demo owner' }, ...uniq], teamOwners: [], teamSubscribers: [] };
  });
  cfg.mapping.boardIds = Object.fromEntries(cfg.matrix.boards.map((b, i) => [b.key, [String(9000 + i)]]));
  cfg.applied = {};
  return { at: new Date().toISOString(), by: 'Demo user', boards, teams: [], users, catalog, errors: [] };
}

// ---- routes ----------------------------------------------------------------------------
async function rbacRoute(p, method, body) {
  const adminOnly = () => { if (!ctx.isAdmin || demo) throw new Error(demo ? 'Demo mode is read only.' : 'Only an account admin can do this.'); };
  const saveMembers = async fn => { adminOnly(); const cfg = await rbacGetCfg(); fn(cfg); await rbacSaveCfg(cfg); return { ok: true }; };
  if (p === '/rbac/state') {
    const cfg = await rbacGetCfg();
    let access = await getBlob('rbac:access');
    if (demo && !access) { access = rbacDemoAccess(cfg); await putBlob('rbac:access', access); await rbacSaveCfg(cfg); }
    const log = (await kvGet('rbac:log')) || { entries: [] };
    return { cfg, access, assess: access ? rbacAssess(cfg, access) : null, log: log.entries, progress: rbacProgress, apiVersion: RBAC_API_VERSION, isAdmin: ctx.isAdmin && !demo, currentUserId: ctx.userId };
  }
  if (p === '/rbac/refresh' && method === 'POST') { adminOnly(); rbacRefresh().catch(() => {}); return { started: true }; }
  if (p === '/rbac/mapping' && method === 'POST') {
    adminOnly();
    const cfg = await rbacGetCfg();
    const clean = a => [...new Set((a || []).map(String).filter(x => /^\d+$/.test(x)))];
    cfg.mapping.boardIds = Object.fromEntries(Object.entries(body.boardIds || {}).map(([k, v]) => [k, clean(v)]).filter(([k, v]) => v.length));
    await rbacSaveCfg(cfg);
    return cfg.mapping;
  }
  if (p === '/rbac/members' && method === 'POST') {
    const roleId = String(body.roleId || ''), userId = String(body.userId || '');
    if (!/^\d+$/.test(userId)) throw new Error('Choose a person first.');
    return saveMembers(cfg => {
      if (!cfg.matrix.roles.some(r => r.id === roleId)) throw new Error(`Unknown role ${roleId}.`);
      const set = new Set(cfg.roleMembers[roleId] || []);
      if (body.action === 'add') set.add(userId); else set.delete(userId);
      if (set.size) cfg.roleMembers[roleId] = [...set]; else delete cfg.roleMembers[roleId];
    });
  }
  if (p === '/rbac/settings' && method === 'POST') {
    return saveMembers(cfg => {
      if (Array.isArray(body.exempt)) cfg.exempt = [...new Set(body.exempt.map(String).filter(x => /^\d+$/.test(x)))];
      if (body.removeNoRole !== undefined) cfg.removeNoRole = !!body.removeNoRole;
    });
  }
  if (p === '/rbac/plan' && method === 'POST') {
    const cfg = await rbacGetCfg(); const access = await getBlob('rbac:access');
    if (!access) throw new Error('Read access from monday first.');
    return rbacPlan(cfg, access, { ...body, currentUserId: ctx.userId });
  }
  if (p === '/rbac/apply' && method === 'POST') { adminOnly(); return rbacApply(body || {}); }
  const e = new Error(`Unknown route ${p}`); e.status = 404; throw e;
}
