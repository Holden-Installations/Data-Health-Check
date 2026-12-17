/* Data Health Check — dhc-ui-access.js
 * The Access tab: roles mapped to people, the issues heat map, the matrix and corrections.
 */
'use strict';

// ---- Access tab (roles mapped to people, issues heat map and corrections) ----------------------
const RB_LEVEL = { G: 'Read and write', A: 'Read only', R: 'No access' };
const RB_SHORT = { G: 'RW', A: 'R', R: '-' };
const RB_STATUS = {
  missing: { cls: 'sMissing', mark: 'Add', name: 'Missing access', text: 'The role needs access to this board type, but the person is not on the board. Correct access adds them at the right level.' },
  excess: { cls: 'sExcess', mark: 'Remove', name: 'Too much access', text: 'The person is on the board, but their role has no access to this board type. Correct access removes them.' },
  wrong: { cls: 'sWrong', mark: 'Fix', name: 'Wrong level', text: 'The person is on the board at a different level than their role needs, such as read and write where read only is required. Correct access sets the right level.' },
  unverified: { cls: 'sUnver', mark: '?', name: 'Level not confirmed', text: 'The person is on the board, but monday does not show whether they can edit or only view. Correct access sets the level, which then shows as correct.' },
  ok: { cls: 'sOk', mark: 'OK', name: 'Correct', text: 'The person is on the board at the level their role needs. This app set that level.' },
  owner: { cls: 'sOwner', mark: 'Owner', name: 'Board owner', text: 'The person owns the board and keeps full rights. The app does not change board owners.' },
  outside: { cls: 'sOut', mark: 'No role', name: 'On the board with no role', text: 'The person is on the board but has no role. Give them a role on the Roles tab, or turn on removal for people with no role.' },
  none: { cls: 'sNone', mark: '', name: 'No access, as expected', text: 'The role has no access to this board type, and the person is not on the board.' }
};
S.rb = { applyProgress: null, sub: 'issues', data: null, progress: null, brush: null, staged: {}, ustaged: {}, sq: '', pat: '', patType: '', person: '', q: '', rq: '', modal: null, mapBoards: null, focusUser: '', focusKey: '' };

async function loadRbac() {
  try { S.rb.data = await api('/rbac/state'); S.rb.progress = S.rb.data.progress; S.rb.mapBoards = null; }
  catch (e) { fail(e); }
  render();
}
function rbBoards() { return S.rb.data.cfg.matrix.boards; }
function rbRoles() { return S.rb.data.cfg.matrix.roles; }
function rbBase(roleId, i) { return S.rb.data.cfg.matrix.cells[roleId][i]; }
function rbLevel(roleId, i) { return S.rb.staged[`${roleId}|${rbBoards()[i].key}`] || rbBase(roleId, i); }
function rbPending() { return Object.keys(S.rb.staged).length + Object.keys(S.rb.ustaged).length; }
function rbEdits() {
  return {
    cells: Object.entries(S.rb.staged).map(([k, level]) => { const [roleId, boardKey] = k.split('|'); return { roleId, boardKey, level }; }),
    overrides: Object.entries(S.rb.ustaged).map(([k, level]) => { const [userId, boardId] = k.split('|'); return { userId, boardId, level }; })
  };
}
function rbStage(roleId, boardKey, level) {
  const i = rbBoards().findIndex(b => b.key === boardKey), k = `${roleId}|${boardKey}`;
  if (S.rb.staged[k] === level || rbBase(roleId, i) === level) delete S.rb.staged[k]; else S.rb.staged[k] = level;
}
function rbUsers() {
  const a = S.rb.data.access; if (!a) return [];
  const m = new Map((a.users || []).map(u => [u.id, niceName(u.name)]));
  for (const t of a.teams || []) for (const u of t.users || []) if (!m.has(u.id)) m.set(u.id, niceName(u.name));
  for (const b of Object.values(a.boards)) for (const u of [...b.subscribers, ...b.owners]) if (!m.has(u.id)) m.set(u.id, niceName(u.name));
  return [...m.entries()].map(([id, name]) => ({ id, name })).sort((x, y) => x.name.localeCompare(y.name));
}
function rbUserName(id) { const u = rbUsers().find(x => x.id === id); return u ? u.name : `User ${id}`; }
function rbIssueTotal(t) { return (t.missing || 0) + (t.excess || 0) + (t.wrong || 0); }

function rbProgressHtml() {
  const p = S.rb.progress;
  if (!p || p.status === 'idle') return '';
  const pct = p.total ? Math.round(p.done / p.total * 100) : 0;
  const running = p.status === 'running';
  return `<div class="banner ${p.status === 'failed' ? 'err' : 'info'}"><div class="spread"><b>${esc(p.label)}</b><span class="small">${p.done} of ${p.total}</span></div>
    ${running ? `<div class="bar big" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" style="margin-top:8px"><i style="width:${pct}%"></i></div>${p.current ? `<div class="small" style="margin-top:6px">${esc(p.current)}</div>` : ''}` : ''}
    ${(p.errors || []).length ? `<details ${running ? '' : 'open'}><summary>${p.errors.length} ${p.errors.length === 1 ? 'problem' : 'problems'}</summary><pre>${esc(p.errors.join('\n'))}</pre></details>` : ''}</div>`;
}

function accessView() {
  const rb = S.rb;
  if (!rb.data) return '<div class="empty">Loading access data</div>';
  const d = rb.data, admin = d.isAdmin, a = d.access;
  const subs = [['issues', 'Issues'], ['roles', 'Roles'], ['matrix', 'Matrix'], ['people', 'By person'], ['setup', 'Setup'], ['changes', 'Change log']];
  const busy = rb.progress && rb.progress.status === 'running';
  const issues = d.assess ? rbIssueTotal(d.assess.totals) : 0;
  let body = '';
  if (rb.sub === 'issues') body = rbIssues();
  else if (rb.sub === 'roles') body = rbRoles2();
  else if (rb.sub === 'matrix') body = rbMatrix();
  else if (rb.sub === 'people') body = rbPeople();
  else if (rb.sub === 'setup') body = rbSetup();
  else body = rbChangeLog();
  return `<div class="spread" style="margin-bottom:12px"><div class="flexwrap">${subs.map(([k, v]) => `<button class="small ${rb.sub === k ? 'on' : ''}" data-a="rbsub" data-k="${k}">${v}</button>`).join('')}</div>
    <div class="row">${a ? `<span class="small muted">Access last read ${esc(when(a.at))}${a.by ? ' by ' + esc(a.by) : ''}</span>` : '<span class="pill amber">Access not read yet</span>'}${admin ? `<button class="small" data-a="rbrefresh" ${busy ? 'disabled' : ''}>Read access from monday</button><button class="primary small" data-a="rbfull" ${busy || !a ? 'disabled' : ''} title="Sets every mapped person to the access their roles need">Correct all access${issues ? ` (${issues})` : ''}</button>` : ''}</div></div>
    ${rbProgressHtml()}${a && (a.errors || []).length && !busy ? `<div class="banner warn"><b>Some boards could not be read.</b><pre>${esc(a.errors.join('\n'))}</pre></div>` : ''}${body}`;
}

// ---- Issues heat map: people against board types -------------------------------------------
function rbIssues() {
  const rb = S.rb, d = rb.data, a = d.access, as = d.assess, admin = d.isAdmin;
  if (!a || !as) return '<div class="card muted">Read access from monday first. The heat map then shows where a person has more or less access than their roles need.</div>';
  const boards = rbBoards().filter(b => (d.cfg.mapping.boardIds[b.key] || []).length);
  const mappedRoles = Object.keys(d.cfg.roleMembers).length;
  if (!boards.length) return '<div class="card muted">No board types are linked to monday boards yet. Link them on the Setup tab.</div>';
  const t = as.totals;
  const q = rb.q.toLowerCase();
  const people = as.people.filter(p => (p.roles.length || p.counts.outside || p.counts.excess || p.counts.missing || p.counts.wrong) && (!q || p.name.toLowerCase().includes(q)));
  people.sort((x, y) => rbIssueTotal(y.counts) - rbIssueTotal(x.counts) || x.name.localeCompare(y.name));
  const groups = []; for (const b of boards) { const g = groups[groups.length - 1]; if (g && g.name === b.group) g.n++; else groups.push({ name: b.group, n: 1 }); }
  const first = boards.map((b, i) => i > 0 && boards[i - 1].group !== b.group);
  const width = 200 + 56 + boards.length * 38 + groups.length * 10;
  const cols = `<colgroup><col style="width:200px">${boards.map((b, i) => `${first[i] ? '<col style="width:10px">' : ''}<col style="width:36px">`).join('')}<col style="width:56px"></colgroup>`;
  const groupHead = groups.map((g, gi) => `${gi ? '<th class="mx-sp"></th>' : ''}<th class="mx-grp" colspan="${g.n}" title="${esc(g.name)}">${g.n >= 3 ? esc(g.name) : ''}</th>`).join('');
  const boardHead = boards.map((b, i) => `${first[i] ? '<th class="mx-sp"></th>' : ''}<th class="mx-b ${rb.focusKey === b.key ? 'sel' : ''}" data-a="rbfocuskey" data-k="${b.key}" title="${esc(b.group + ' | ' + b.name)}. Click to correct this board type."><div>${esc(b.name)}</div></th>`).join('');
  const rows = people.map(p => {
    const cells = boards.map((b, i) => {
      const ks = p.keyStatus[b.key] || { status: 'none' }, s = RB_STATUS[ks.status];
      const tip = `${p.name} on ${b.group} | ${b.name}\n${s.name}. ${s.text}\n${ks.exp ? 'Their roles need: ' + RB_LEVEL[ks.exp].toLowerCase() + '.' : 'They have no role that covers this board type.'}`;
      return `${first[i] ? '<td class="mx-sp"></td>' : ''}<td class="mxc ${s.cls}" data-a="rbcell" data-u="${p.id}" data-k="${b.key}" data-tip="${esc(tip)}">${s.mark}</td>`;
    }).join('');
    const n = rbIssueTotal(p.counts);
    return `<tr><th class="mx-r ${rb.focusUser === p.id ? 'sel' : ''}" data-a="rbfocususer" data-u="${p.id}" title="Click to correct this person">${esc(p.name)}${p.exempt ? ' <span class="faint small">(exempt)</span>' : ''}${!p.roles.length ? ' <span class="faint small">(no role)</span>' : ''}</th>${cells}<td class="mx-tot ${n ? 'bad' : ''}">${n || ''}</td></tr>`;
  }).join('');
  const totalRow = `<tr><th class="mx-r">Issues per board type</th>${boards.map((b, i) => `${first[i] ? '<td class="mx-sp"></td>' : ''}<td class="mx-tot ${as.byKey[b.key] ? 'bad' : ''}">${as.byKey[b.key] || ''}</td>`).join('')}<td class="mx-tot bad">${rbIssueTotal(t)}</td></tr>`;
  const fu = rb.focusUser && as.people.find(p => p.id === rb.focusUser), fk = rb.focusKey && boards.find(b => b.key === rb.focusKey);
  const panel = (fu || fk) ? `<div class="banner info" style="margin-bottom:10px"><div class="spread"><div>${fu ? `<b>${esc(fu.name)}</b>: ${rbIssueTotal(fu.counts)} ${rbIssueTotal(fu.counts) === 1 ? 'issue' : 'issues'} across boards.` : ''}${fu && fk ? ' ' : ''}${fk ? `<b>${esc(fk.group)} | ${esc(fk.name)}</b>: ${as.byKey[fk.key] || 0} ${(as.byKey[fk.key] || 0) === 1 ? 'person' : 'people'} with an issue.` : ''}</div>
      <div class="row">${admin && fu ? `<button class="small primary" data-a="rbfixuser" data-u="${fu.id}">Correct this person</button><button class="small" data-a="rbopenperson" data-u="${fu.id}">Open details</button>` : ''}${admin && fk ? `<button class="small primary" data-a="rbfixkey" data-k="${fk.key}">Correct this board type</button>` : ''}<button class="small" data-a="rbclearfocus">Clear</button></div></div></div>` : '';
  const stat = (k, n) => `<div class="statbox ${RB_STATUS[k].cls}" data-tip="${esc(RB_STATUS[k].text)}"><div class="n">${n}</div><div class="small">${esc(RB_STATUS[k].name)}</div></div>`;
  return `<div class="card"><div class="spread"><div><div class="label">Issues</div><h2>Where access differs from the roles</h2></div><div class="row"><button class="small" data-a="rbexport" data-k="issues">Download issues CSV</button></div></div>
    <p class="muted" style="margin:6px 0 10px">Each row is a person and each column is a board type. The colour shows how the person's access on those boards compares with what their roles need. Hover over any cell or colour for an explanation.</p>
    ${!mappedRoles ? '<div class="banner warn">No one is mapped to a role yet, so every person on a board shows as having no role. Map people to roles on the Roles tab.</div>' : ''}
    <div class="statrow">${stat('missing', t.missing)}${stat('excess', t.excess)}${stat('wrong', t.wrong)}${stat('unverified', t.unverified)}${stat('outside', t.outside)}</div>
    <div class="flexwrap" style="margin:12px 0"><input type="search" placeholder="Search people" value="${esc(rb.q)}" data-a="rbq"><span class="small muted">${people.length} ${people.length === 1 ? 'person' : 'people'} shown</span></div>
    ${panel}
    <div class="mx-wrap"><table class="mx" style="width:${width}px">${cols}<thead><tr><th class="mx-corner" rowspan="2">Person</th>${groupHead}<th class="mx-corner" rowspan="2">Issues</th></tr><tr>${boardHead}</tr></thead><tbody>${rows}${totalRow}</tbody></table></div>
    <div class="keygrid">${[
      ['Needs correcting', 'Correct all access fixes these.', ['missing', 'excess', 'wrong']],
      ['Needs checking', 'Yellow is confirmed by a correction. Purple needs a role or removal.', ['unverified', 'outside']],
      ['No action needed', 'Nothing to change.', ['ok', 'owner', 'none']]
    ].map(([title, note, ks]) => `<div class="keybox"><div class="label">${title}</div><div class="small muted" style="margin-bottom:6px">${note}</div>${ks.map(k => `<div class="keyrow" data-tip="${esc(RB_STATUS[k].text)}"><span class="sw ${RB_STATUS[k].cls}"></span> ${esc(RB_STATUS[k].name)}</div>`).join('')}</div>`).join('')}</div>
    <p class="small faint" style="margin-top:10px">monday lists who is on a board but not whether each person can edit or only view. A level shows as confirmed after this app has set it. Until then it shows as not confirmed, and Correct all access sets it.</p></div>`;
}

// ---- Roles: map people to roles --------------------------------------------------------------
function rbRoles2() {
  const rb = S.rb, d = rb.data, admin = d.isAdmin, a = d.access;
  if (!a) return '<div class="card muted">Read access from monday first, so the people in your account can be listed.</div>';
  const users = rbUsers(), q = rb.rq.toLowerCase();
  const roleCount = new Map(); for (const ids of Object.values(d.cfg.roleMembers)) ids.forEach(id => roleCount.set(id, (roleCount.get(id) || 0) + 1));
  const noRole = users.filter(u => !roleCount.has(u.id));
  let html = '', lastGroup = null;
  for (const r of rbRoles()) {
    if (r.group !== lastGroup) { html += `<div class="sec label">${esc(r.group)}</div>`; lastGroup = r.group; }
    const members = d.cfg.roleMembers[r.id] || [];
    const chips = members.map(id => `<span class="chip">${esc(rbUserName(id))}${admin ? ` <button class="x" data-a="rbremove" data-r="${r.id}" data-u="${id}" title="Remove from this role">x</button>` : ''}</span>`).join('');
    const choices = users.filter(u => !members.includes(u.id) && (!q || u.name.toLowerCase().includes(q)));
    html += `<div class="card" style="padding:14px 18px"><div class="spread"><div><b>${esc(r.name)}</b> <span class="faint small">${members.length} ${members.length === 1 ? 'person' : 'people'}</span></div>
      ${admin ? `<select data-a="rbaddrole" data-r="${r.id}"><option value="">Add a person</option>${choices.map(u => `<option value="${esc(u.id)}">${esc(u.name)}</option>`).join('')}</select>` : ''}</div>
      <div class="chips" style="margin-top:8px">${chips || '<span class="muted small">No one is mapped to this role yet.</span>'}</div></div>`;
  }
  const exempt = d.cfg.exempt;
  const exChips = exempt.map(id => `<span class="chip">${esc(rbUserName(id))}${admin ? ` <button class="x" data-a="rbexemptoff" data-u="${id}" title="Include again">x</button>` : ''}</span>`).join('');
  return `<div class="card"><div class="label">Roles</div><h2>Who holds each role</h2><p class="muted" style="margin:6px 0 10px">Add one or more people to each role. A person can hold several roles and gets the highest level any of them allows. Access follows the Matrix tab. Adding a person saves the mapping, and the Issues tab shows what needs correcting.</p>
    <div class="flexwrap"><input type="search" placeholder="Filter the people lists" value="${esc(rb.rq)}" data-a="rbrq"><span class="small muted">${noRole.length} of ${users.length} people have no role</span></div></div>
    ${html}
    <div class="card"><div class="label">Options</div><h2 style="margin-bottom:8px">Exempt people and people with no role</h2>
      <p class="muted small" style="margin:0 0 8px">A full pass does not change exempt people. Use this for admins and board owners who need access beyond their role.</p>
      <div class="chips" style="margin-bottom:8px">${exChips || '<span class="muted small">No one is exempt.</span>'}</div>
      ${admin ? `<div class="flexwrap"><select data-a="rbaddexempt"><option value="">Add an exempt person</option>${users.filter(u => !exempt.includes(u.id)).map(u => `<option value="${esc(u.id)}">${esc(u.name)}</option>`).join('')}</select></div>
      <label class="small" style="display:flex;gap:8px;align-items:center;margin-top:12px"><input type="checkbox" data-a="rbremovenorole" ${d.cfg.removeNoRole ? 'checked' : ''}> Remove people who have no role from the mapped boards during a full pass</label>
      <div class="small faint" style="margin-top:4px">This is off by default. Turn it on only after every person who needs access has a role.</div>` : ''}</div>`;
}

// ---- Matrix: what each role needs ------------------------------------------------------------
function rbMatrix() {
  const rb = S.rb, d = rb.data, admin = d.isAdmin, boards = rbBoards(), roles = rbRoles();
  const groups = []; for (const b of boards) { const g = groups[groups.length - 1]; if (g && g.name === b.group) g.n++; else groups.push({ name: b.group, n: 1 }); }
  const unmappedBoards = boards.filter(b => !(d.cfg.mapping.boardIds[b.key] || []).length).length;
  const staged = rbPending();
  const firstOfGroup = boards.map((b, i) => i > 0 && boards[i - 1].group !== b.group);
  const width = 220 + boards.length * 38 + groups.length * 10;
  const cols = `<colgroup><col style="width:220px">${boards.map((b, i) => `${firstOfGroup[i] ? '<col style="width:10px">' : ''}<col style="width:36px">`).join('')}</colgroup>`;
  const span = boards.length + groups.length - 1;
  let rows = '', lastGroup = null;
  for (const r of roles) {
    if (r.group !== lastGroup) { rows += `<tr><td class="mx-g" colspan="${span + 1}">${esc(r.group)}</td></tr>`; lastGroup = r.group; }
    const n = (d.cfg.roleMembers[r.id] || []).length;
    rows += `<tr><th class="mx-r" data-mxrow="${r.id}" title="Click with a brush selected to set every board for this role">${esc(r.name)} <span class="faint small">${n}</span></th>${boards.map((b, i) => {
      const lvl = rbLevel(r.id, i), isStaged = !!rb.staged[`${r.id}|${b.key}`];
      return `${firstOfGroup[i] ? '<td class="mx-sp"></td>' : ''}<td class="mxc L${lvl}${isStaged ? ' staged' : ''}" data-mx="${r.id}|${b.key}" title="${esc(`${r.name} on ${b.group} | ${b.name}: ${RB_LEVEL[lvl]}${isStaged ? ' (pending change)' : ''}`)}">${RB_SHORT[lvl]}</td>`;
    }).join('')}</tr>`;
  }
  const groupHead = groups.map((g, gi) => `${gi ? '<th class="mx-sp"></th>' : ''}<th class="mx-grp" colspan="${g.n}" title="${esc(g.name)}">${g.n >= 3 ? esc(g.name) : ''}</th>`).join('');
  const boardHead = boards.map((b, i) => `${firstOfGroup[i] ? '<th class="mx-sp"></th>' : ''}<th class="mx-b" data-mxcol="${b.key}" title="${esc(b.group + ' | ' + b.name)}"><div>${esc(b.name)}</div></th>`).join('');
  return `<div class="card"><div class="spread"><div><div class="label">Matrix</div><h2>What each role needs on each board</h2></div>
      <div class="row"><button class="small" data-a="rbexport" data-k="matrix">Download matrix CSV</button></div></div>
    <p class="muted" style="margin:6px 0 10px">Each row is an operational role and each column is a board type. Green is read and write, amber is read only and red is no access. The number beside a role is how many people hold it. Changing a cell updates the requirement and the access of everyone in that role.</p>
    ${admin ? `<div class="flexwrap" style="margin-bottom:10px"><span class="small muted">Brush:</span>${['G', 'A', 'R'].map(l => `<button class="small ${rb.brush === l ? 'on' : ''}" data-a="rbbrush" data-l="${l}"><span class="sw L${l}"></span> ${RB_LEVEL[l]}</button>`).join('')}<button class="small ${rb.brush ? '' : 'on'}" data-a="rbbrush" data-l="">No brush</button><span class="small faint">Pick a brush and click cells, a role name or a board name to stage changes.</span></div>` : '<p class="small faint">Only an admin can change access.</p>'}
    ${unmappedBoards ? `<div class="banner warn">${unmappedBoards} board types have no monday board linked. Link them on the Setup tab so people can be compared and corrected there.</div>` : ''}
    <div class="mx-wrap"><table class="mx" style="width:${width}px">${cols}<thead><tr><th class="mx-corner" rowspan="2">Role</th>${groupHead}</tr><tr>${boardHead}</tr></thead><tbody>${rows}</tbody></table></div>
    <div class="legend" style="margin-top:12px;gap:14px"><span><span class="sw LG"></span> Read and write</span><span><span class="sw LA"></span> Read only</span><span><span class="sw LR"></span> No access</span><span><span class="sw staged"></span> Pending change</span></div></div>
    ${staged ? `<div class="stagebar"><b>${staged} pending ${staged === 1 ? 'change' : 'changes'}</b><div class="row"><button data-a="rbdiscard">Discard</button><button class="primary" data-a="rbreview">Review and apply</button></div></div>` : ''}`;
}

// ---- By person ---------------------------------------------------------------------------------
function rbPeople() {
  const rb = S.rb, d = rb.data, a = d.access, as = d.assess, admin = d.isAdmin;
  if (!a || !as) return '<div class="card muted">Read access from monday first.</div>';
  const q = rb.q.toLowerCase();
  const people = as.people.filter(p => !q || p.name.toLowerCase().includes(q));
  const p = as.people.find(x => x.id === rb.person);
  let detail = '<div class="card muted">Pick a person to see which boards they can reach and what their roles need.</div>';
  if (p) {
    const myRoles = rbRoles().filter(r => p.roles.includes(r.id));
    const rowsHtml = rbBoards().flatMap(b => (d.cfg.mapping.boardIds[b.key] || []).map(id => ({ b, id }))).map(({ b, id }) => {
      const live = a.boards[id], c = p.cells[id];
      if (!live || !c) return `<tr><td>${esc(b.group)} | ${esc(b.name)}</td><td colspan="3" class="muted">Board not read.</td></tr>`;
      const s = RB_STATUS[c.status], cur = rb.ustaged[`${p.id}|${id}`];
      const ov = d.cfg.overrides.find(o => o.userId === p.id && o.boardId === id);
      const how = c.via.length ? `${s.name}, through team ${c.via.join(', ')}` : s.name;
      return `<tr><td><b>${esc(live.name)}</b>${blink(id)}<div class="faint small">${esc(live.owners.length ? 'Owner: ' + live.owners.map(o => niceName(o.name)).join(', ') : 'No board owner')} - ${esc(b.group)}${live.permissions ? ' - board default: ' + esc(live.permissions) : ''}</div></td>
        <td>${c.exp ? `<span class="sw L${c.exp}"></span> ${RB_LEVEL[c.exp]}${ov ? '<div class="faint small">Set for this person</div>' : ''}` : '<span class="faint">No matching role</span>'}</td>
        <td><span data-tip="${esc(s.text)}"><span class="sw ${s.cls}"></span> ${esc(how)}</span></td>
        <td>${admin && !c.owner ? `<div class="flexwrap">${['G', 'A', 'R'].map(l => `<button class="small ${cur === l ? 'on' : ''}" data-a="rbuser" data-u="${p.id}" data-b="${id}" data-l="${l}">${l === 'R' ? 'None' : RB_LEVEL[l]}</button>`).join('')}${ov ? `<button class="small ${cur === 'clear' ? 'on' : ''}" data-a="rbuser" data-u="${p.id}" data-b="${id}" data-l="clear">Use role</button>` : ''}</div>` : '<span class="faint">-</span>'}</td></tr>`;
    }).join('');
    detail = `<div class="card"><div class="spread"><div><div class="label">Person</div><h2>${esc(p.name)}</h2></div><div class="row">${admin ? `<button class="small primary" data-a="rbfixuser" data-u="${p.id}">Correct this person</button>` : ''}<button class="small" data-a="rbexport" data-k="person" data-u="${p.id}">Download CSV</button></div></div>
      <div class="small muted" style="margin:6px 0 10px">Roles: ${myRoles.length ? esc(myRoles.map(r => r.name).join(', ')) : 'none mapped'}.${p.exempt ? ' This person is exempt from full passes.' : ''}</div>
      <table><thead><tr><th>Board</th><th>Roles need</th><th>Access in monday</th><th>Set for this person</th></tr></thead><tbody>${rowsHtml}</tbody></table>
      <div class="small faint" style="margin-top:8px">The buttons on the right set this person on that board, whatever the role says. Choose Use role to go back to the role.</div></div>`;
  }
  const staged = rbPending();
  return `<div class="flexwrap" style="margin-bottom:12px"><input type="search" placeholder="Search people" value="${esc(rb.q)}" data-a="rbq"><select data-a="rbperson"><option value="">Choose a person</option>${people.map(x => `<option value="${esc(x.id)}" ${rb.person === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select><button class="small" data-a="rbexport" data-k="access">Download full access report</button></div>${detail}
    ${staged ? `<div class="stagebar"><b>${staged} pending ${staged === 1 ? 'change' : 'changes'}</b><div class="row"><button data-a="rbdiscard">Discard</button><button class="primary" data-a="rbreview">Review and apply</button></div></div>` : ''}`;
}

function rbTypeOf(id) { const m = S.rb.mapBoards || {}; return Object.keys(m).find(k => (m[k] || []).includes(id)) || ''; }
function rbSetType(id, key) {
  const m = S.rb.mapBoards;
  for (const k of Object.keys(m)) { m[k] = (m[k] || []).filter(x => x !== id); if (!m[k].length) delete m[k]; }
  if (key) (m[key] = m[key] || []).push(id);
}
function rbSetup() {
  const rb = S.rb, d = rb.data, admin = d.isAdmin, a = d.access;
  if (!a) return '<div class="card muted">Read access from monday first, so the boards can be listed.</div>';
  const catalog = (a.catalog || []).filter(c => c.type === 'board' || !c.type);
  const boardIds = rb.mapBoards || (rb.mapBoards = JSON.parse(JSON.stringify(d.cfg.mapping.boardIds)));
  const typeLabel = b => `${b.group} | ${b.name}${b.note ? ` (${b.note})` : ''}`;
  const q = rb.sq.toLowerCase();
  const shown = catalog.filter(c => !q || c.name.toLowerCase().includes(q));
  const unassigned = catalog.filter(c => !rbTypeOf(c.id)).length;
  const counts = rbBoards().map(b => ({ b, n: (boardIds[b.key] || []).length }));
  return `<div class="card"><div class="label">Setup</div><h2>Board types</h2><p class="muted" style="margin:6px 0 10px">Each column in the matrix is a board type, such as Projects or Call-Offs. Give every monday board a type so the matrix applies to it. Boards named like 2026-001 | EEMS03 are matched to the project board type automatically.</p>
    <div class="pills" style="margin-bottom:12px">${counts.map(c => `<span class="pill ${c.n ? '' : 'grey'}">${esc(c.b.name)}: ${c.n}</span>`).join('')}</div>
    <div class="small muted" style="margin-bottom:10px">${unassigned} of ${catalog.length} boards have no type and are left out of the matrix.</div>
    ${admin ? `<div class="flexwrap" style="margin-bottom:12px"><span class="small muted">Assign by name:</span><input type="text" placeholder="Name contains" value="${esc(rb.pat)}" data-a="rbpat"><select data-a="rbpattype"><option value="">Choose a board type</option>${rbBoards().map(b => `<option value="${b.key}" ${rb.patType === b.key ? 'selected' : ''}>${esc(typeLabel(b))}</option>`).join('')}</select><button class="small" data-a="rbapplypat">Assign matching boards</button></div>` : ''}
    <div class="flexwrap" style="margin-bottom:8px"><input type="search" placeholder="Search boards" value="${esc(rb.sq)}" data-a="rbsq"><span class="muted small">${shown.length} boards</span></div>
    <div style="max-height:460px;overflow:auto"><table><thead><tr><th>monday board</th><th>Board type</th></tr></thead><tbody>${shown.map(c => { const cur = rbTypeOf(c.id); return `<tr><td>${esc(c.name)}</td><td><select data-a="rbtype" data-id="${esc(c.id)}" ${admin ? '' : 'disabled'}><option value="">Not in the matrix</option>${rbBoards().map(b => `<option value="${b.key}" ${cur === b.key ? 'selected' : ''}>${esc(typeLabel(b))}</option>`).join('')}</select></td></tr>`; }).join('')}</tbody></table></div>
    ${admin ? '<div style="margin-top:12px"><button class="primary" data-a="rbsavemap">Save mapping and read access</button></div>' : ''}</div>`;
}

function rbChangeLog() {
  const log = S.rb.data.log || [];
  return `<div class="card"><div class="spread"><div><div class="label">History</div><h2>Changes made from this app</h2></div><button class="small" data-a="rbexport" data-k="log">Download CSV</button></div>
    ${log.length ? `<table><thead><tr><th>When</th><th>By</th><th>Change</th><th>Result</th></tr></thead><tbody>${log.map(e => `<tr><td class="muted">${esc(when(e.t))}</td><td>${esc(e.by || '')}</td><td>${esc(e.change)}</td><td>${e.ok ? '<span class="pill green">Done</span>' : `<span class="pill red">Failed</span>${e.error ? `<details><summary>Detail</summary><pre class="detail">${esc(e.error)}</pre></details>` : ''}`}</td></tr>`).join('')}</tbody></table>` : '<div class="muted" style="margin-top:8px">No changes have been made from this app yet.</div>'}</div>`;
}

function rbModal() {
  const m = S.rb.modal;
  if (!m || S.tab !== 'access') return '';
  const p = S.rb.applyProgress;
  if (m.applied && p) {
    const pct = p.total ? Math.round(p.done / p.total * 100) : 0, fin = p.status !== 'running';
    return `<div class="overlay"><div class="modal"><h2>${fin ? esc(p.label) : 'Applying changes'}</h2>
      <div class="bar big" style="margin:12px 0"><i style="width:${pct}%"></i></div><div class="small muted">${p.done} of ${p.total} done${p.current && !fin ? '. Now: ' + esc(p.current) : ''}</div>
      ${(p.results || []).length ? `<table style="margin-top:12px"><tbody>${p.results.map(r => `<tr><td>${esc(r.text)}</td><td>${r.ok ? '<span class="pill green">Done</span>' : `<span class="pill red">Failed</span>${r.error ? `<details><summary>Detail</summary><pre class="detail">${esc(r.error)}</pre></details>` : ''}`}</td></tr>`).join('')}</tbody></table>` : ''}
      ${fin ? '<div style="margin-top:14px" class="row"><button class="primary" data-a="rbclose">Close</button></div>' : ''}</div></div>`;
  }
  const pl = m.plan;
  if (!pl) return `<div class="overlay"><div class="modal"><div class="empty">Working out the changes</div></div></div>`;
  const sum = pl.summary;
  const parts = [];
  if (sum.added) parts.push(`${sum.added} to add`);
  if (sum.roles) parts.push(`${sum.roles} ${sum.roles === 1 ? 'role' : 'roles'} to set`);
  if (sum.removed) parts.push(`${sum.removed} to remove`);
  const modeBox = m.chooseMode ? `<div class="flexwrap" style="margin-bottom:10px"><label class="small"><input type="radio" name="rbmode" data-a="rbmode" data-m="full" ${m.opts.mode !== 'issues' ? 'checked' : ''}> Set every mapped person to the matrix. This also confirms levels monday does not show.</label><label class="small"><input type="radio" name="rbmode" data-a="rbmode" data-m="issues" ${m.opts.mode === 'issues' ? 'checked' : ''}> Fix only the issues found</label></div>` : '';
  return `<div class="overlay"><div class="modal"><h2>${esc(m.title || 'Review changes in monday')}</h2>
    ${modeBox}
    <p class="muted" style="margin:6px 0 10px">${pl.ops.length ? `${esc(parts.join(', '))}, across ${sum.people} ${sum.people === 1 ? 'person' : 'people'} and ${sum.boards} ${sum.boards === 1 ? 'board' : 'boards'}. Nothing changes in monday until you apply.` : 'These edits need no change in monday.'}</p>
    ${pl.warnings.map(w => `<div class="banner warn" style="margin-bottom:8px">${esc(w)}</div>`).join('')}
    ${pl.ops.length ? `<div style="max-height:320px;overflow:auto"><table><tbody>${pl.ops.map(o => `<tr><td>${esc(o.text)}</td></tr>`).join('')}</tbody></table></div>` : ''}
    <div class="row" style="margin-top:14px"><button class="primary" data-a="rbapply" ${pl.ops.length || (sum.requirements || sum.exceptions) ? '' : 'disabled'}>Apply ${pl.ops.length} ${pl.ops.length === 1 ? 'change' : 'changes'}</button><button data-a="rbclose">Cancel</button></div></div></div>`;
}

function rbCsv(rows) { return rows.map(r => r.map(v => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`).join(',')).join('\r\n'); }
function rbDownload(name, text) {
  try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv' })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); toast('ok', 'File downloaded.'); }
  catch (e) { toast('err', 'The download was blocked in this window.', e.message); }
}
function rbExport(kind, userId) {
  const d = S.rb.data, a = d.access, day = new Date().toISOString().slice(0, 10);
  if (kind === 'matrix') {
    const rows = [['Role group', 'Role', 'People', ...rbBoards().map(b => `${b.group} | ${b.name}`)]];
    for (const r of rbRoles()) rows.push([r.group, r.name, (d.cfg.roleMembers[r.id] || []).map(rbUserName).join('; '), ...rbBoards().map((b, i) => RB_LEVEL[rbBase(r.id, i)])]);
    return rbDownload(`access-matrix-${day}.csv`, rbCsv(rows));
  }
  if (kind === 'log') return rbDownload(`access-changes-${day}.csv`, rbCsv([['When', 'By', 'Change', 'Result', 'Error'], ...(d.log || []).map(e => [e.t, e.by, e.change, e.ok ? 'Done' : 'Failed', e.error || ''])]));
  if (!a || !d.assess) return toast('err', 'Read access from monday first.');
  if (kind === 'issues') {
    const rows = [['Person', 'Roles', 'Board', 'Board type', 'Roles need', 'Status']];
    for (const p of d.assess.people) for (const [id, c] of Object.entries(p.cells)) if (['missing', 'excess', 'wrong', 'unverified', 'outside'].includes(c.status)) rows.push([p.name, p.roles.map(r => (rbRoles().find(x => x.id === r) || {}).name).join('; '), (a.boards[id] || {}).name || id, c.key, c.exp ? RB_LEVEL[c.exp] : 'No role', RB_STATUS[c.status].name]);
    return rbDownload(`access-issues-${day}.csv`, rbCsv(rows));
  }
  const rows = [['Board', 'Who', 'Type', 'Via']];
  for (const b of Object.values(a.boards)) {
    for (const u of b.owners) if (!userId || u.id === userId) rows.push([b.name, u.name, 'User', 'Board owner']);
    for (const t of b.teamOwners) if (!userId) rows.push([b.name, t.name, 'Team', 'Team owner']);
    for (const t of b.teamSubscribers) if (!userId) rows.push([b.name, t.name, 'Team', 'Team member']);
    for (const u of b.subscribers) if ((!userId || u.id === userId) && !b.owners.some(o => o.id === u.id)) rows.push([b.name, u.name, 'User', 'Added directly']);
  }
  rbDownload(userId ? `access-person-${day}.csv` : `access-report-${day}.csv`, rbCsv(rows));
}

async function rbShowPlan(opts, title, chooseMode) {
  S.rb.modal = { opts, title, chooseMode: !!chooseMode, plan: null };
  render();
  try { S.rb.modal.plan = await api('/rbac/plan', { method: 'POST', body: opts }); }
  catch (e) { S.rb.modal = null; fail(e); }
  render();
}
function rbClearStaged() { S.rb.staged = {}; S.rb.ustaged = {}; }

// Handles clicks for the Access tab. Returns true when the click was handled.
async function rbClick(t) {
  const rb = S.rb;
  try {
    if (t.dataset.mx || t.dataset.mxrow || t.dataset.mxcol) {
      if (!rb.data || !rb.data.isAdmin) { toast('err', 'Only an admin can change access.'); return true; }
      if (!rb.brush) { toast('ok', 'Pick a brush above the matrix first.'); return true; }
      if (t.dataset.mx) { const [r, k] = t.dataset.mx.split('|'); rbStage(r, k, rb.brush); }
      else if (t.dataset.mxrow) rbBoards().forEach(b => rbStage(t.dataset.mxrow, b.key, rb.brush));
      else rbRoles().forEach(r => rbStage(r.id, t.dataset.mxcol, rb.brush));
      render(); return true;
    }
    const a = t.dataset.a;
    if (!a || !a.startsWith('rb')) return false;
    if (a === 'rbsub') { rb.sub = t.dataset.k; render(); }
    else if (a === 'rbbrush') { rb.brush = t.dataset.l || null; render(); }
    else if (a === 'rbdiscard') { rbClearStaged(); render(); }
    else if (a === 'rbrefresh') { await api('/rbac/refresh', { method: 'POST' }); }
    else if (a === 'rbfull') { await rbShowPlan({ mode: 'full' }, 'Correct all access', true); }
    else if (a === 'rbfixuser') { await rbShowPlan({ mode: 'full', users: [t.dataset.u] }, `Correct access for ${rbUserName(t.dataset.u)}`); }
    else if (a === 'rbfixkey') { const b = rbBoards().find(x => x.key === t.dataset.k); await rbShowPlan({ mode: 'full', boardIds: rb.data.cfg.mapping.boardIds[t.dataset.k] || [] }, `Correct access on ${b ? b.name : 'this board type'}`); }
    else if (a === 'rbfocuskey') { rb.focusKey = rb.focusKey === t.dataset.k ? '' : t.dataset.k; render(); }
    else if (a === 'rbfocususer') { rb.focusUser = rb.focusUser === t.dataset.u ? '' : t.dataset.u; render(); }
    else if (a === 'rbcell') { rb.focusUser = t.dataset.u; rb.focusKey = t.dataset.k; render(); }
    else if (a === 'rbclearfocus') { rb.focusUser = ''; rb.focusKey = ''; render(); }
    else if (a === 'rbopenperson') { rb.person = t.dataset.u; rb.sub = 'people'; render(); }
    else if (a === 'rbmode') { const m = rb.modal; if (m) { m.opts = { ...m.opts, mode: t.dataset.m }; m.plan = null; render(); try { m.plan = await api('/rbac/plan', { method: 'POST', body: m.opts }); } catch (e) { rb.modal = null; fail(e); } render(); } return true; }
    else if (a === 'rbreview') { await rbShowPlan({ mode: 'issues', ...rbEdits() }, 'Review changes in monday'); }
    else if (a === 'rbclose') { const done = rb.modal && rb.modal.applied; rb.modal = null; if (done) { rbClearStaged(); await loadRbac(); } else render(); }
    else if (a === 'rbapply') {
      const opts = rb.modal.opts, r = await api('/rbac/apply', { method: 'POST', body: opts });
      if (!r.started) { toast(r.saved ? 'ok' : 'err', r.reason || 'Nothing was applied.'); rb.modal = null; rbClearStaged(); await loadRbac(); } else { rb.modal.applied = true; rb.applyProgress = { kind: 'apply', status: 'running', label: 'Applying changes', done: 0, total: r.total, results: [] }; render(); }
    }
    else if (a === 'rbuser') {
      const k = `${t.dataset.u}|${t.dataset.b}`;
      if (rb.ustaged[k] === t.dataset.l) delete rb.ustaged[k]; else rb.ustaged[k] = t.dataset.l;
      render();
    }
    else if (a === 'rbremove') { await api('/rbac/members', { method: 'POST', body: { roleId: t.dataset.r, userId: t.dataset.u, action: 'remove' } }); await loadRbac(); }
    else if (a === 'rbexemptoff') { const ex = rb.data.cfg.exempt.filter(x => x !== t.dataset.u); await api('/rbac/settings', { method: 'POST', body: { exempt: ex } }); await loadRbac(); }
    else if (a === 'rbsavemap') {
      await api('/rbac/mapping', { method: 'POST', body: { boardIds: rb.mapBoards } });
      await api('/rbac/refresh', { method: 'POST' }); rb.mapBoards = null; toast('ok', 'The mapping is saved and access is being read.');
    }
    else if (a === 'rbapplypat') {
      if (!rb.pat.trim() || !rb.patType) { toast('err', 'Enter part of a board name and choose a board type first.'); return true; }
      const cat = (rb.data.access.catalog || []).filter(c => (c.type === 'board' || !c.type) && c.name.toLowerCase().includes(rb.pat.trim().toLowerCase()));
      cat.forEach(c => rbSetType(c.id, rb.patType)); toast('ok', `${cat.length} ${cat.length === 1 ? 'board' : 'boards'} assigned. Save the mapping to apply it.`); render();
    }
    else if (a === 'rbselftest') { S.selftest = null; render(); S.selftest = await api('/diag/selftest', { method: 'POST' }); S.diag = await api('/diag'); render(); }
    else if (a === 'rbdiagcopy') { S.diag = await api('/diag'); copyText(diagText()); }
    else if (a === 'rbexport') rbExport(t.dataset.k, t.dataset.u);
    return true;
  } catch (e) { fail(e); return true; }
}
function rbInput(t) {
  if (t.dataset.a === 'rbq') { S.rb.q = t.value; render(); return true; }
  if (t.dataset.a === 'rbrq') { S.rb.rq = t.value; render(); return true; }
  if (t.dataset.a === 'rbsq') { S.rb.sq = t.value; render(); return true; }
  if (t.dataset.a === 'rbpat') { S.rb.pat = t.value; return true; }
  return false;
}
function rbChange(t) {
  const rb = S.rb;
  const run = async fn => { try { await fn(); } catch (e) { fail(e); } };
  if (t.dataset.a === 'rbperson') { rb.person = t.value; render(); return true; }
  if (t.dataset.a === 'rbpattype') { rb.patType = t.value; return true; }
  if (t.dataset.a === 'rbtype') { rbSetType(t.dataset.id, t.value); render(); return true; }
  if (t.dataset.a === 'rbaddrole') { if (t.value) run(async () => { await api('/rbac/members', { method: 'POST', body: { roleId: t.dataset.r, userId: t.value, action: 'add' } }); await loadRbac(); }); return true; }
  if (t.dataset.a === 'rbaddexempt') { if (t.value) run(async () => { await api('/rbac/settings', { method: 'POST', body: { exempt: [...rb.data.cfg.exempt, t.value] } }); await loadRbac(); }); return true; }
  if (t.dataset.a === 'rbremovenorole') { run(async () => { await api('/rbac/settings', { method: 'POST', body: { removeNoRole: t.checked } }); await loadRbac(); }); return true; }
  return false;
}
