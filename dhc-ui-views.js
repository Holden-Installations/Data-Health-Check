/* Data Health Check — dhc-ui-views.js
 * Every tab and panel of the screen, and render().
 */
'use strict';

// ---- views -----------------------------------------------------------------------------------
function header() {
  const st = S.state, sn = S.snap, run = st.scan && st.scan.status === 'running';
  const wsNames = sn ? sn.workspaces.map(w => w.name).join(', ') : (st.sources.workspaceIds.join(', '));
  let actions = '';
  if (sn) actions += `<span class="pill grey" title="${esc(when(sn.generatedAt))}">Cached ${esc(ago(sn.generatedAt))}</span>`;
  actions += `<span class="faint small">${st.autoRefresh ? 'Refreshes on open when older than ' + st.staleDays + ' days' : 'Cache refreshes when an admin runs it'}</span>`;
  if (!st.isAdmin && !st.demo) actions += `<span class="pill amber" title="Only account admins can refresh or change settings">Read only</span>`;
  if (st.isAdmin && !st.demo) {
    if (run) actions += `<button data-a="cancel">Cancel refresh</button>`;
    else if (S.confirm) actions += `<div class="row"><span class="small muted">A refresh rescans every board in this window and takes about 5 minutes. Keep the window open.</span><button class="primary" data-a="refresh">Confirm</button><button data-a="noconfirm">Cancel</button></div>`;
    else actions += `<button class="primary" data-a="askrefresh">Run full refresh</button>`;
  }
  return `<div class="top"><div><h1>${esc(APP_NAME)}</h1><p class="sub">Checks every board in ${esc(wsNames)} for unusual values and gaps, then shows who owns the items that need attention. Results come from a weekly cache. A full refresh rescans everything.</p></div><div class="top-actions">${actions}</div></div>`;
}
function progress() {
  const sc = S.state.scan;
  if (!sc || sc.status !== 'running') {
    if (sc && sc.status === 'interrupted') return `<div class="banner warn"><b>The last refresh was interrupted.</b> ${esc(sc.error)}</div>`;
    if (sc && sc.status === 'failed') return `<div class="banner err"><b>The last refresh failed.</b> ${esc((sc.error || '').split('\n')[0])}<details><summary>Show full error</summary><pre>${esc(sc.error)}</pre></details></div>`;
    return '';
  }
  const pct = sc.queueLength ? Math.round(sc.idx / sc.queueLength * 100) : 0;
  return `<div class="banner info"><div class="spread"><b>Refresh running (${esc(sc.trigger)})</b><span class="small">${sc.phase === 'discover' ? 'Finding boards' : `${sc.idx} of ${sc.queueLength} boards`}${sc.current ? ' - ' + esc(sc.current) : ''}</span></div><div class="bar" style="margin-top:8px"><i style="width:${pct}%"></i></div><div class="small" style="margin-top:6px">${sc.errors} ${sc.errors === 1 ? 'error' : 'errors'}, ${sc.warnings} ${sc.warnings === 1 ? 'warning' : 'warnings'} so far. Keep this window open until the scan finishes. <button class="link" data-tab="log">Open the run log</button></div></div>`;
}
function staleBanner() {
  const st = S.state;
  if (!S.snap || st.demo) return '';
  const days = Math.floor((Date.now() - new Date(S.snap.generatedAt)) / 86400000);
  if (days < st.staleDays) return '';
  return `<div class="banner warn">The cache is ${days} days old. ${st.isAdmin ? 'Run a full refresh to update it.' : 'Ask an admin to run a full refresh.'}</div>`;
}
function ruleBanner() {
  if (!S.snap || !S.state.rules) return '';
  const pick = r => JSON.stringify([r.requiredColumns, r.ignoreColumns, r.keyColumns, r.ownerColumns, r.logBoardIds, r.suggestThreshold, r.suggestMinItems, r.outlierMinN, r.iqrMultiplier, r.staleDays]);
  const a = S.snap.rules, b = S.state.rules;
  const same = pick({ requiredColumns: a.requiredColumns || {}, ignoreColumns: a.ignoreColumns || {}, keyColumns: a.keyColumns || {}, ownerColumns: a.ownerColumns || {}, logBoardIds: a.logBoardIds || [], ...a }) === pick(b);
  const srcSame = JSON.stringify([S.snap.sources.workspaceIds, S.snap.sources.includeBoardIds, S.snap.sources.excludeBoardIds]) === JSON.stringify([S.state.sources.workspaceIds, S.state.sources.includeBoardIds, S.state.sources.excludeBoardIds]);
  if (same && srcSame) return '';
  return `<div class="banner warn">Sources or rules were changed after the last scan. The results below reflect the old settings until the next refresh.</div>`;
}
function tabs() {
  const items = [['overview', 'Overview'], ['boards', 'Boards'], ['owners', 'Owners'], ['items', 'Items'], ['sources', 'Sources'], ['rules', 'Rules'], ['log', 'Run log']];
  return `<div class="tabs">${items.map(([k, v]) => `<button class="tab ${S.tab === k ? 'on' : ''}" data-tab="${k}">${v}</button>`).join('')}</div>`;
}
function suggestedToggle(d) {
  const n = S.snap.totals.issuesBySeverity.suggested || 0;
  if (!n) return '';
  return `<div class="row small muted"><label><input type="checkbox" data-a="sugg" ${S.suggested ? 'checked' : ''}> Include ${num(n)} suggested missing value checks</label><span>Columns filled on at least ${Math.round(((S.state.rules || {}).suggestThreshold || 0.9) * 100)}% of items that nobody has confirmed as required yet.</span></div>`;
}

function heatMap(d) {
  const rate = S.heat.metric === 'rate';
  const rows = Object.entries(d.perBoard).map(([id, v]) => {
    const b = d.boardById[id];
    const f = rate ? (b && b.items ? 100 / b.items : 0) : 1;
    return { id, b, v, f, total: v.issues * f };
  }).filter(r => r.b).sort((a, b) => b.total - a.total);
  if (!rows.length) return '';
  const shown = S.heat.all ? rows : rows.slice(0, 15);
  const maxCell = Math.max(0.0001, ...shown.flatMap(r => TYPES.map(t => (r.v.byType[t] || 0) * r.f)));
  const maxTotal = Math.max(0.0001, ...shown.map(r => r.total));
  const fmt = n => (rate ? String(Math.round(n * 10) / 10) : String(n));
  const paint = (n, max) => {
    const t = Math.sqrt(n / max);
    return `background:hsl(${Math.round(45 * (1 - t))},${Math.round(95 - 20 * t)}%,${Math.round(90 - 45 * t)}%);color:${t > 0.55 ? '#fff' : '#1f2430'}`;
  };
  return `<div class="card" style="margin-top:16px"><div class="spread"><div><div class="label">Heat map</div><h2>Where the issues are</h2></div>
    <div class="flexwrap"><button class="small ${rate ? '' : 'on'}" data-a="heatmetric" data-m="count">Issue count</button><button class="small ${rate ? 'on' : ''}" data-a="heatmetric" data-m="rate">Per 100 items</button></div></div>
    <p class="muted" style="margin:6px 0 12px">Each row is a board and each column is a type of check. Darker cells hold more issues. Click a row to open the board.</p>
    <div style="overflow-x:auto"><table><thead><tr><th>Board</th>${TYPES.map(t => `<th style="text-align:center" title="${esc(TYPE_HELP[t])}">${HEAT_LABEL[t]}</th>`).join('')}<th style="text-align:center">Total</th></tr></thead><tbody>
    ${shown.map(r => `<tr class="click" data-board="${esc(r.id)}"><td class="hmname"><b>${esc(r.b.name)}</b><div class="faint small">${esc(r.b.folder || 'No folder')} - ${num(r.b.items)} items</div></td>${TYPES.map(t => { const n = (r.v.byType[t] || 0) * r.f; return n ? `<td class="hm" style="${paint(n, maxCell)}" title="${esc(r.b.name)}: ${fmt(n)} ${rate ? 'issues per 100 items' : 'issues'}, ${esc(TYPE_LABEL[t])}">${fmt(n)}</td>` : '<td class="hm0"></td>'; }).join('')}<td class="hm" style="${paint(r.total, maxTotal)}">${fmt(r.total)}</td></tr>`).join('')}
    </tbody></table></div>
    <div class="spread" style="margin-top:10px"><div class="legend"><span>Fewer</span><i></i><span>More</span></div>${rows.length > 15 ? `<button class="small" data-a="heatall">${S.heat.all ? 'Show the top 15 boards' : `Show all ${rows.length} boards with issues`}</button>` : `<span class="small faint">${rows.length} ${rows.length === 1 ? 'board has' : 'boards have'} issues</span>`}</div></div>`;
}

function overview() {
  const sn = S.snap, d = derive(), t = sn.totals;
  const pctClean = t.items ? Math.round((1 - d.items.length / t.items) * 100) : 100;
  const maxType = Math.max(1, ...TYPES.map(x => d.byType[x] || 0));
  const topBoards = Object.entries(d.perBoard).sort((a, b) => b[1].issues - a[1].issues).slice(0, 7);
  const topOwners = Object.entries(d.perOwner).sort((a, b) => b[1].issues - a[1].issues).slice(0, 6);
  const hy = {};
  for (const b of sn.boards) for (const h of b.hygiene || []) { const k = h.replace(/^\d+ /, '').replace(/^Name shared by \d+ boards/, 'Name shared by several boards'); hy[k] = (hy[k] || 0) + 1; }
  const errBoards = sn.boards.filter(b => b.status === 'FAILED' || b.status === 'PARTIAL');
  const logErrors = (sn.log || []).filter(l => l.level === 'error').length;
  return `${suggestedToggle(d)}
  <div class="grid g4" style="margin-top:10px">
    <div class="card stat"><div class="label">Boards scanned</div><div class="num">${num(t.boards)}</div><div class="note">${t.boardsFailed ? `<span class="pill red">${t.boardsFailed} failed</span> ` : ''}${t.boardsPartial ? `<span class="pill amber">${t.boardsPartial} partial</span>` : ''}${!t.boardsFailed && !t.boardsPartial ? 'All read successfully' : ''}</div></div>
    <div class="card stat"><div class="label">Items scanned</div><div class="num">${num(t.items)}</div><div class="note">${num(t.users)} users, ${num(t.deactivatedUsers)} deactivated</div></div>
    <div class="card stat"><div class="label">Items with issues</div><div class="num">${num(d.items.length)}</div><div class="note">${pctClean}% of items are clean</div></div>
    <div class="card stat"><div class="label">Issues found</div><div class="num">${num(d.issues)}</div><div class="note">${d.hidden ? num(d.hidden) + ' suggested checks hidden' : 'Across all checks'}</div></div>
  </div>
  ${heatMap(d)}
  <div class="grid g2" style="margin-top:16px">
    <div class="card"><div class="label">By check</div><h2 style="margin-bottom:8px">Issues by type</h2>
      ${TYPES.map(x => `<div class="typebar" title="${esc(TYPE_HELP[x])}"><span>${TYPE_LABEL[x]}</span><div class="bar"><i style="width:${Math.round((d.byType[x] || 0) / maxType * 100)}%"></i></div><b style="text-align:right">${num(d.byType[x] || 0)}</b></div>`).join('')}
      <div class="small faint" style="margin-top:8px">Hover a check to see what it looks for.</div></div>
    <div class="card"><div class="label">Follow up</div><h2 style="margin-bottom:8px">Owners with most issues</h2>
      ${topOwners.length ? `<table><tbody>${topOwners.map(([k, v]) => `<tr class="click" data-owner="${esc(k)}"><td>${esc(ownerName(k))}</td><td class="r muted">${num(v.items)} items</td><td class="r"><b>${num(v.issues)}</b></td></tr>`).join('')}</tbody></table>` : '<div class="muted">No issues found.</div>'}
      <div class="small faint" style="margin-top:8px">Owners come from each board's owner column, with fallbacks explained on the Owners tab.</div></div>
  </div>
  <div class="grid g2" style="margin-top:16px">
    <div class="card"><div class="label">Where to look</div><h2 style="margin-bottom:8px">Boards needing attention</h2>
      ${topBoards.length ? `<table><tbody>${topBoards.map(([id, v]) => `<tr class="click" data-board="${esc(id)}"><td>${esc((d.boardById[id] || {}).name)}<div class="faint small">${esc((d.boardById[id] || {}).folder || 'No folder')}</div></td><td class="r muted">${num(v.items)} items</td><td class="r"><b>${num(v.issues)}</b></td></tr>`).join('')}</tbody></table>` : '<div class="muted">No issues found.</div>'}</div>
    <div class="card"><div class="label">Housekeeping</div><h2 style="margin-bottom:10px">Board structure</h2>
      <div class="pills">${Object.keys(hy).length ? Object.entries(hy).map(([k, v]) => `<span class="pill amber">${esc(k)}: ${v}</span>`).join('') : '<span class="pill green">Nothing to tidy</span>'}</div>
      <hr class="rule"><div class="label">Scan health</div>
      <div style="margin-top:6px">${errBoards.length ? errBoards.map(b => `<div><span class="pill ${b.status === 'FAILED' ? 'red' : 'amber'}">${esc(b.status)}</span> ${esc(b.name)}</div>`).join('') : '<span class="pill green">Every board was read</span>'}</div>
      <div class="small muted" style="margin-top:8px">${logErrors} ${logErrors === 1 ? 'error' : 'errors'} in the last run. <button class="link" data-tab="log">Open the run log</button></div></div>
  </div>`;
}

function boardsView() {
  const sn = S.snap, d = derive();
  if (S.boardId) return boardDetail(S.boardId);
  const q = S.q.toLowerCase();
  const rows = sn.boards.filter(b => !q || b.name.toLowerCase().includes(q) || (b.folder || '').toLowerCase().includes(q))
    .map(b => ({ b, v: d.perBoard[b.id] || { issues: 0, items: 0 } })).sort((a, b) => b.v.issues - a.v.issues || a.b.name.localeCompare(b.b.name));
  return `<div class="spread" style="margin-bottom:12px"><input type="search" placeholder="Search boards or folders" value="${esc(S.q)}" data-a="q"><span class="muted small">${rows.length} boards</span></div>
  <div class="card" style="padding:6px 10px"><table><thead><tr><th>Board</th><th>Folder</th><th class="r">Items</th><th class="r">Issues</th><th>Status and housekeeping</th></tr></thead><tbody>
  ${rows.map(({ b, v }) => `<tr class="click" data-board="${esc(b.id)}"><td><b>${esc(b.name)}</b><div class="faint small">${esc(b.type === 'sub_items_board' ? 'Subitems' : b.type)}</div></td><td class="muted">${esc(b.folder || '')}</td><td class="r">${num(b.items)}</td><td class="r">${v.issues ? `<b>${num(v.issues)}</b>` : '<span class="faint">0</span>'}</td><td><div class="pills">${b.status !== 'OK' ? `<span class="pill ${b.status === 'FAILED' ? 'red' : 'grey'}">${esc(b.status)}</span>` : ''}${b.isLog ? '<span class="pill grey">Log board</span>' : ''}${(b.hygiene || []).map(h => `<span class="pill amber">${esc(h)}</span>`).join('')}</div></td></tr>`).join('')}
  </tbody></table></div>`;
}

function boardDetail(id) {
  const sn = S.snap, d = derive(), b = d.boardById[id];
  if (!b) { S.boardId = null; return boardsView(); }
  const rules = S.state.rules, admin = S.state.isAdmin && !S.state.demo;
  const has = (map, col) => ((rules[map] || {})[id] || []).includes(col);
  const cols = sn.columns.filter(c => c.b === id);
  const flagsByCol = {};
  for (const it of d.items) if (it.b === id) for (const f of it.vf) flagsByCol[f.c] = (flagsByCol[f.c] || 0) + 1;
  cols.sort((a, b) => (flagsByCol[b.title] || 0) - (flagsByCol[a.title] || 0));
  const items = d.items.filter(i => i.b === id).slice(0, 60);
  return `<div class="row" style="margin-bottom:12px"><button data-a="back">Back to boards</button><h2>${esc(b.name)}</h2>${b.isLog ? '<span class="pill grey">Log board</span>' : ''}${(b.hygiene || []).map(h => `<span class="pill amber">${esc(h)}</span>`).join('')}</div>
  ${b.status === 'FAILED' ? `<div class="banner err"><b>This board could not be read.</b><pre>${esc(b.error)}</pre></div>` : ''}
  <div class="card"><div class="row small muted"><span>${num(b.items)} items</span><span>${b.groups} groups (${b.emptyGroups} empty)</span><span>${b.columns} columns</span><span>Owner column: ${b.ownerColumn ? esc(b.ownerColumn.title) : 'none'}</span><span>Board owners: ${esc((b.boardOwners || []).map(o => o.name).join(', ') || 'none')}</span></div></div>
  <div class="sec label">Columns</div>
  <div class="card" style="padding:6px 10px"><table><thead><tr><th>Column</th><th>Type</th><th class="r">Filled</th><th>Checks</th><th class="r">Issues</th>${admin ? '<th>Rules</th>' : ''}</tr></thead><tbody>
  ${cols.map(c => `<tr><td><b>${esc(c.title)}</b>${c.unused ? ' <span class="pill amber">unused</span>' : ''}${c.required === 'suggested' ? ' <span class="pill grey">suggested required</span>' : ''}${c.required === 'rule' ? ' <span class="pill green">required</span>' : ''}${c.ignored ? ' <span class="pill grey">ignored</span>' : ''}</td><td class="muted">${esc(c.type)}</td><td class="r">${c.fillRate == null ? '' : Math.round(c.fillRate * 100) + '%'}</td><td class="muted small">${esc(c.rules || '')}${c.top ? `<div class="faint">${esc(c.top)}</div>` : ''}</td><td class="r">${flagsByCol[c.title] ? `<b>${flagsByCol[c.title]}</b>` : '<span class="faint">0</span>'}</td>
  ${admin ? `<td><div class="flexwrap"><button class="small ${has('requiredColumns', c.id) ? 'on' : ''}" data-ov="required" data-b="${esc(id)}" data-c="${esc(c.id)}">Required</button><button class="small ${has('ignoreColumns', c.id) ? 'on' : ''}" data-ov="ignore" data-b="${esc(id)}" data-c="${esc(c.id)}">Ignore</button><button class="small ${has('keyColumns', c.id) ? 'on' : ''}" data-ov="key" data-b="${esc(id)}" data-c="${esc(c.id)}">Key</button>${c.cls === 'people' ? `<button class="small ${(rules.ownerColumns || {})[id] === c.id ? 'on' : ''}" data-ov="owner" data-b="${esc(id)}" data-c="${esc(c.id)}">Owner</button>` : ''}</div></td>` : ''}</tr>`).join('')}
  </tbody></table>${admin ? '<div class="small faint" style="padding:8px 10px">Key: columns that together identify an item. Any repeat of that combination is a duplicate. Changes apply on the next refresh.</div>' : ''}</div>
  <div class="sec label">Items with issues</div>${itemTable(items, false)}`;
}

function itemTable(items, showBoard) {
  if (!items.length) return '<div class="card muted">No items with issues.</div>';
  return `<div class="card" style="padding:6px 10px"><table><thead><tr><th>Item</th>${showBoard ? '<th>Board</th>' : ''}<th>Owner</th><th>Issues</th></tr></thead><tbody>${items.map(it => `<tr><td><span class="itemlink" data-open="${esc(it.i)}" data-b="${esc(it.b)}">${esc(it.n || '(no name)')}</span></td>${showBoard ? `<td class="muted">${esc((derive().boardById[it.b] || {}).name)}</td>` : ''}<td class="muted">${esc(it.o.map(ownerName).join(', '))}<div class="faint small">${esc(SRC_LABEL[it.os] || '')}</div></td><td>${it.vf.map(f => `<div class="small"><span class="pill ${f.s === 'suggested' ? 'grey' : ''}">${esc(TYPE_LABEL[f.t])}</span> <b>${esc(f.c)}</b>: ${esc(f.d)}</div>`).join('')}</td></tr>`).join('')}</tbody></table></div>`;
}

function ownersView() {
  const sn = S.snap, d = derive();
  if (S.ownerKey) return ownerDetail(S.ownerKey);
  const keys = new Set([...Object.keys(sn.ownerTotals)]);
  const rows = [...keys].map(k => { const t = sn.ownerTotals[k], v = d.perOwner[k] || { issues: 0, items: 0, byType: {}, src: {} }; return { k, t, v }; }).sort((a, b) => b.v.items - a.v.items || b.v.issues - a.v.issues);
  return `<div class="card" style="padding:6px 10px"><table><thead><tr><th>Owner</th><th class="r">Items</th><th class="r">With issues</th><th class="r">Rate</th>${TYPES.map(t => `<th class="r" title="${esc(TYPE_HELP[t])}">${esc(TYPE_LABEL[t].split(' ')[0])}</th>`).join('')}<th>Owner source</th></tr></thead><tbody>
  ${rows.map(({ k, t, v }) => { const o = sn.owners[k] || {}; return `<tr class="${k === 'unassigned' ? '' : 'click'}" ${k === 'unassigned' ? '' : `data-owner="${esc(k)}"`}><td><b>${esc(o.name || k)}</b>${o.active === false ? ' <span class="pill red">deactivated</span>' : ''}<div class="faint small">${esc(o.email || '')}</div></td><td class="r">${num(t.items)}</td><td class="r">${v.items ? `<b>${num(v.items)}</b>` : '<span class="faint">0</span>'}</td><td class="r muted">${t.items ? Math.round(v.items / t.items * 100) + '%' : ''}</td>${TYPES.map(x => `<td class="r ${v.byType[x] ? '' : 'faint'}">${v.byType[x] || 0}</td>`).join('')}<td class="small muted">${Object.entries(t.src).map(([s, n]) => `${esc(SRC_LABEL[s] || s)} ${n}`).join(', ')}</td></tr>`; }).join('')}
  </tbody></table></div>
  <div class="small muted" style="margin-top:10px">Owner comes from the board's owner column. Items without one use the parent item's owner. If the board has exactly one board owner, that person is next. The item creator is the last fallback. The source column shows how firmly each item belongs to its owner.</div>`;
}

function ownerDetail(k) {
  const sn = S.snap, d = derive(), o = sn.owners[k] || { name: k };
  const items = d.items.filter(i => i.o.includes(k));
  const msg = followUp(k, items);
  return `<div class="row" style="margin-bottom:12px"><button data-a="back">Back to owners</button><h2>${esc(o.name)}</h2><span class="muted">${items.length} items with issues</span></div>
  <div class="card"><div class="spread"><h2>Follow-up message</h2><button class="primary" data-a="copy" data-t="msg">Copy to clipboard</button></div><textarea id="msg" readonly style="margin-top:10px">${esc(msg)}</textarea></div>
  <div class="sec label">Items</div>${itemTable(items.slice(0, 100), true)}${items.length > 100 ? `<div class="small muted" style="margin-top:8px">Showing the first 100 of ${items.length}.</div>` : ''}`;
}
function followUp(k, items) {
  const sn = S.snap, d = derive(), first = (sn.owners[k] || { name: 'there' }).name.split(' ')[0];
  const ws = sn.workspaces.map(w => w.name).join(' and ');
  const byBoard = {};
  for (const it of items) (byBoard[it.b] ||= []).push(it);
  let t = `Hi ${first},\n\nThe data quality review of ${ws} found ${items.length} item${items.length === 1 ? '' : 's'} assigned to you that need attention. Please correct them or confirm the values.\n`;
  for (const [b, list] of Object.entries(byBoard)) {
    t += `\n${(d.boardById[b] || {}).name} (${list.length})\n`;
    for (const it of list.slice(0, 12)) t += `- ${it.n || '(no name)'}: ${it.vf.slice(0, 3).map(f => `${f.c}, ${f.d}`).join('; ')}\n`;
    if (list.length > 12) t += `- and ${list.length - 12} more\n`;
  }
  return t + `\nIf a value is correct as it is, let me know so the rule can be adjusted.`;
}

function itemsView() {
  const sn = S.snap, d = derive();
  const q = S.q.toLowerCase();
  let list = d.items.filter(i => (!S.fBoard || i.b === S.fBoard) && (!S.fOwner || i.o.includes(S.fOwner)) && (!S.fType || i.vf.some(f => f.t === S.fType)) && (!q || (i.n || '').toLowerCase().includes(q)));
  const pages = Math.max(1, Math.ceil(list.length / 100));
  if (S.page >= pages) S.page = 0;
  const slice = list.slice(S.page * 100, S.page * 100 + 100);
  const opts = (arr, sel) => arr.map(([v, l]) => `<option value="${esc(v)}" ${sel === v ? 'selected' : ''}>${esc(l)}</option>`).join('');
  return `${suggestedToggle(d)}<div class="flexwrap" style="margin:10px 0 14px"><input type="search" placeholder="Search item names" value="${esc(S.q)}" data-a="q">
  <select data-a="fType"><option value="">All checks</option>${opts(TYPES.map(t => [t, TYPE_LABEL[t]]), S.fType)}</select>
  <select data-a="fBoard"><option value="">All boards</option>${opts(Object.keys(d.perBoard).map(id => [id, d.boardById[id].name]), S.fBoard)}</select>
  <select data-a="fOwner"><option value="">All owners</option>${opts(Object.keys(d.perOwner).map(k => [k, ownerName(k)]), S.fOwner)}</select>
  <span class="muted small">${num(list.length)} items</span></div>
  ${itemTable(slice, true)}
  ${pages > 1 ? `<div class="row" style="margin-top:12px"><button data-a="prev" ${S.page === 0 ? 'disabled' : ''}>Previous</button><span class="muted small">Page ${S.page + 1} of ${pages}</span><button data-a="next" ${S.page >= pages - 1 ? 'disabled' : ''}>Next</button></div>` : ''}`;
}

function sourcesView() {
  const st = S.state, admin = st.isAdmin && !st.demo;
  const src = S.srcDraft || (S.srcDraft = JSON.parse(JSON.stringify(st.sources)));
  const cat = S.snap ? S.snap.catalog : [];
  const wsName = id => { const w = S.snap && S.snap.workspaces.find(x => x.id === id); return w ? w.name : (S.wsLookup && S.wsLookup.id === id ? S.wsLookup.name : ''); };
  const included = new Set(src.includeBoardIds), excluded = new Set(src.excludeBoardIds);
  const extra = src.includeBoardIds.filter(id => !cat.some(b => b.id === id));
  return `<div class="card"><div class="label">Access</div><h2>Who the scan runs as</h2>
    <p class="muted" style="margin:6px 0 0">The scan uses the monday permissions of the admin who runs the refresh${st.user ? ` (currently ${esc(st.user)})` : ''}. Boards that person cannot see are missing from the audit, so an account admin who is a member of every board should run it. The scan runs in this browser window and the result is cached for everyone who opens this view.</p></div>
  <div class="card"><div class="label">Scope</div><h2>Workspaces</h2><p class="muted" style="margin:6px 0 10px">Every board in these workspaces is audited.</p>
    <div class="pills" style="margin-bottom:12px">${src.workspaceIds.map(id => `<span class="pill">${esc(wsName(id) ? wsName(id) + ' ' : '')}${esc(id)}${admin ? ` <button class="link" data-a="rmws" data-id="${esc(id)}" title="Remove">x</button>` : ''}</span>`).join('') || '<span class="muted">None</span>'}</div>
    ${admin ? `<div class="row"><input type="text" id="wsid" placeholder="Workspace ID"><button data-a="addws">Add workspace</button>${S.wsLookup ? `<span class="small muted">Found ${esc(S.wsLookup.name)}</span>` : ''}</div>` : ''}</div>
  <div class="card"><div class="spread"><div><div class="label">Scope</div><h2>Boards</h2></div>${S.srcDirty ? `<div class="row"><span class="small muted">Unsaved changes</span><button class="primary" data-a="savesrc">Save sources</button></div>` : ''}</div>
    <p class="muted" style="margin:6px 0 10px">Switch a board off to leave it out. Add a board from another workspace by ID or URL. Changes apply on the next refresh.</p>
    ${admin ? `<div class="row" style="margin-bottom:12px"><input type="text" id="bid" placeholder="Board ID or URL"><button data-a="addboard">Look up and add</button>${S.lookup ? `<span class="small muted">Found ${esc(S.lookup.name)} (${esc(S.lookup.type)})</span>` : ''}</div>` : ''}
    <table><thead><tr><th>Board</th><th>Workspace</th><th>Folder</th><th class="r">Items</th><th>Audit</th></tr></thead><tbody>
    ${cat.map(b => { const inc = !excluded.has(b.id); return `<tr><td>${esc(b.name)}<div class="faint small">${esc(b.type === 'sub_items_board' ? 'Subitems' : b.type)}</div></td><td class="muted">${esc(b.workspaceId || '')}</td><td class="muted">${esc(b.folder || '')}</td><td class="r">${b.items == null ? '' : num(b.items)}</td><td>${admin ? `<button class="small ${inc ? 'on' : ''}" data-a="toggleboard" data-id="${esc(b.id)}">${inc ? 'Included' : 'Excluded'}</button>` : `<span class="pill ${inc ? 'green' : 'grey'}">${inc ? 'Included' : 'Excluded'}</span>`}</td></tr>`; }).join('')}
    ${extra.map(id => `<tr><td>Board ${esc(id)} <span class="pill">added</span></td><td></td><td></td><td></td><td>${admin ? `<button class="small" data-a="rmboard" data-id="${esc(id)}">Remove</button>` : ''}</td></tr>`).join('')}
    </tbody></table>${!cat.length ? '<div class="muted" style="padding:10px">The board list appears after the first refresh.</div>' : ''}</div>`;
}

function rulesView() {
  const st = S.state, admin = st.isAdmin && !st.demo, r = S.ruleDraft || (S.ruleDraft = JSON.parse(JSON.stringify(st.rules)));
  const sn = S.snap, cat = sn ? sn.catalog : [];
  const field = (k, label, help, step) => `<div style="margin-bottom:12px"><div><b>${label}</b></div><div class="small muted" style="margin-bottom:4px">${help}</div><input type="number" step="${step}" data-rule="${k}" value="${esc(r[k])}" ${admin ? '' : 'disabled'} style="width:120px"></div>`;
  const overrides = [];
  for (const [map, label] of [['requiredColumns', 'Required'], ['ignoreColumns', 'Ignored'], ['keyColumns', 'Key'], ['ownerColumns', 'Owner column']])
    for (const [b, v] of Object.entries(st.rules[map] || {})) for (const c of [].concat(v)) {
      const board = sn && sn.boards.find(x => x.id === b); const col = sn && sn.columns.find(x => x.b === b && x.id === c);
      overrides.push({ map, label, b, c, bn: board ? board.name : b, cn: col ? col.title : c });
    }
  return `<div class="card"><div class="label">Thresholds</div><h2 style="margin-bottom:12px">When a value counts as unusual</h2>
    ${field('suggestThreshold', 'Suggested required', 'A column filled on at least this share of items counts as a suggested required column. 0.9 means 90%.', 0.01)}
    ${field('suggestMinItems', 'Minimum items for suggestions', 'Boards with fewer items than this get no suggested required columns.', 1)}
    ${field('outlierMinN', 'Minimum values for outlier tests', 'Outlier tests on numbers and on dates need at least this many values in the column. Small samples give false alarms.', 1)}
    ${field('iqrMultiplier', 'Outlier distance', 'A value counts as an outlier when it sits this many multiples of the middle-half spread outside that range. A setting of 3 catches clear outliers.', 0.5)}
    ${field('staleDays', 'Stale after (days)', 'Items not updated for this long are counted as stale on the board summary.', 1)}
    ${admin ? '<button class="primary" data-a="saverules">Save thresholds</button>' : ''}</div>
  <div class="card"><div class="label">Logging</div><h2>Verbose run log</h2><p class="muted" style="margin:6px 0 10px">Records every API call with its timing and complexity cost, plus the result for each board. Errors and warnings are always recorded in full. The log keeps up to ${SCAN_LOG_VERBOSE} entries when verbose logging is on.</p>
    <label><input type="checkbox" data-a="verbose" ${st.rules.verbose ? 'checked' : ''} ${admin ? '' : 'disabled'}> Verbose logging for the next scan</label></div>
  <div class="card"><div class="label">Cache</div><h2>Weekly refresh</h2><p class="muted" style="margin:6px 0 10px">A browser app cannot run on a timer. With this on, the first admin who opens the view after the cache is ${st.staleDays} days old starts a refresh automatically.</p>
    <label><input type="checkbox" data-a="auto" ${st.autoRefresh ? 'checked' : ''} ${admin ? '' : 'disabled'}> Refresh on open when the cache is older than ${st.staleDays} days</label></div>
  <div class="card"><div class="label">Log boards</div><h2>Boards that hold automation rows</h2><p class="muted" style="margin:6px 0 10px">Boards where automations write rows, such as a deployment log. They are skipped by item checks and only counted for error rows.</p>
    <div class="flexwrap">${cat.filter(b => b.type !== 'document').map(b => { const on = (r.logBoardIds || []).includes(b.id); return `<button class="small ${on ? 'on' : ''}" data-a="togglelog" data-id="${esc(b.id)}" ${admin ? '' : 'disabled'}>${esc(b.name)}</button>`; }).join('') || '<span class="muted">The board list appears after the first refresh.</span>'}</div>
    ${admin ? '<div style="margin-top:12px"><button class="primary" data-a="saverules">Save log boards</button></div>' : ''}</div>
  <div class="card"><div class="label">Overrides</div><h2 style="margin-bottom:8px">Column rules set by an admin</h2>
    ${overrides.length ? `<table><tbody>${overrides.map(o => `<tr><td><span class="pill ${o.map === 'ignoreColumns' ? 'grey' : 'green'}">${o.label}</span></td><td>${esc(o.bn)}</td><td>${esc(o.cn)}</td><td class="r">${admin ? `<button class="small" data-ov="${{ requiredColumns: 'required', ignoreColumns: 'ignore', keyColumns: 'key', ownerColumns: 'owner' }[o.map]}" data-b="${esc(o.b)}" data-c="${esc(o.c)}" data-off="1">Remove</button>` : ''}</td></tr>`).join('')}</tbody></table>` : '<div class="muted">No overrides are set. Open a board on the Boards tab to add them.</div>'}</div>`;
}

function logHtml() {
  const L = S.log;
  if (!L) return '<div class="empty">Loading the run log</div>';
  const sc = L.scan;
  const entries = (L.log || []).filter(e => S.logLevel === 'all' || e.level === S.logLevel);
  return `<div class="card"><div class="spread"><div><div class="label">Last scan</div><h2>${sc ? esc(sc.status) : 'No scan yet'}${sc ? ` <span class="faint small">${esc(sc.trigger)}, started ${esc(when(sc.startedAt))}</span>` : ''}</h2></div><div class="row"><button data-a="reloadlog">Reload</button><button data-a="copy" data-t="log">Copy full log</button><button data-a="download">Download log</button></div></div>
    ${S.state.rules.verbose ? '' : '<div class="small muted" style="margin-top:6px">Verbose logging is off. Switch it on in the Rules tab to record every API call and board result in the next scan.</div>'}
    ${sc ? `<div class="small muted" style="margin-top:6px">${sc.errors} ${sc.errors === 1 ? 'error' : 'errors'}, ${sc.warnings} ${sc.warnings === 1 ? 'warning' : 'warnings'}, ${num(sc.apiCalls)} API calls${sc.finishedAt ? ', finished ' + esc(when(sc.finishedAt)) : ''}</div>` : ''}</div>
    <div class="flexwrap" style="margin:14px 0 6px">${['all', 'error', 'warn', 'info', 'debug'].map(l => `<button class="small ${S.logLevel === l ? 'on' : ''}" data-a="loglevel" data-l="${l}">${l === 'all' ? 'All' : l === 'error' ? 'Errors' : l === 'warn' ? 'Warnings' : l === 'info' ? 'Info' : 'Debug'}</button>`).join('')}<span class="muted small">${entries.length} entries</span></div>
    <div class="card">${entries.length ? entries.map(e => `<div class="logrow"><span class="pill ${e.level === 'error' ? 'red' : e.level === 'warn' ? 'amber' : e.level === 'debug' ? '' : 'grey'}">${esc(e.level)}</span> <span class="faint small">${esc(when(e.t))}</span> ${esc(e.msg)}${e.detail ? `<details><summary>Full detail and suggested fix</summary><pre class="detail">${esc(e.detail)}</pre></details>` : ''}</div>`).join('') : '<div class="muted">No log entries match this filter.</div>'}</div>`;
}

function body() {
  if (!S.snap) {
    const run = S.state.scan && S.state.scan.status === 'running';
    return `<div class="card empty"><h2>No data yet</h2><p>${run ? 'The first scan is running. This page updates when it finishes.' : S.state.isAdmin ? 'Run the first full refresh to scan the workspace.' : 'An admin needs to run the first refresh.'}</p></div>`;
  }
  switch (S.tab) {
    case 'overview': return overview();
    case 'boards': return boardsView();
    case 'owners': return ownersView();
    case 'items': return itemsView();
    default: return '';
  }
}

function render() {
  const app = document.getElementById('app');
  if (!S.state) { app.innerHTML = S.toast ? errBox() : '<div class="empty">Loading the app</div>'; return; }
  const focus = document.activeElement && document.activeElement.getAttribute && document.activeElement.getAttribute('data-a') === 'q';
  const pos = focus ? document.activeElement.selectionStart : 0;
  let main;
  if (S.tab === 'sources') main = sourcesView();
  else if (S.tab === 'rules') main = rulesView();
  else if (S.tab === 'log') main = logHtml();
  else main = body();
  app.innerHTML = header() + progress() + staleBanner() + (S.tab === 'overview' || S.tab === 'boards' || S.tab === 'owners' || S.tab === 'items' ? ruleBanner() : '') + tabs() + main + (S.toast ? errBox() : '');
  if (focus) { const el = app.querySelector('[data-a="q"]'); if (el) { el.focus(); el.setSelectionRange(pos, pos); } }
}
function errBox() {
  const t = S.toast;
  return `<div class="toast"><div class="banner ${t.kind === 'err' ? 'err' : 'info'}" style="margin:0"><div class="spread"><b>${esc(t.msg)}</b><button class="link" data-a="dismiss">Close</button></div>${t.detail ? `<details open><summary>Details</summary><pre>${esc(t.detail)}</pre></details>` : ''}</div></div>`;
}
