/* Data Health Check — dhc-ui-governance.js
 * The governance guide.
 */
'use strict';

// ---- Governance guide -------------------------------------------------------------------------
const GOV_PRINCIPLES = [
  { title: 'Ownership', items: [
    'Name one owner and one backup for each board. Owners fix the items listed for them, so the Owners tab works as a ready task list.',
    'Note the owner in the board description or in a People column. A clear owner shortens every follow-up.'
  ] },
  { title: 'Naming', items: [
    'Follow a single pattern for project boards, such as 2026-001 | PRJ01 | Project name (year, sequence, code and name).',
    'Rename a board as soon as it is created from a template. Boards still called Project Name look like repeats in this app.',
    'Keep column titles the same across boards of one type, so rules and reports work on every board.'
  ] },
  { title: 'Columns and labels', items: [
    'Mark must-have columns as required on the Rules tab. Columns marked usually filled in are a good starting list.',
    'Keep one set of status labels for each board type. Variants such as Done and Complete split reports, and the label variants check finds them.',
    'Use status and dropdown columns where the answer comes from a list, and keep free text for notes.',
    'Store dates in date columns and amounts in number columns. Text in these fields causes most format problems.'
  ] },
  { title: 'Templates and repeats', items: [
    'Create new projects from one approved template, and give that template a single owner.',
    'Set a key column, such as the project code, on the Rules tab so repeated values are flagged.',
    'Search for an existing board before creating a new one.'
  ] },
  { title: 'Archive and delete', items: [
    'Archive finished boards and items. Archived data stays available until someone deletes it.',
    'Deleted boards and items stay in the trash for 30 days and are then removed permanently. An admin or the person who deleted them can restore them from the avatar menu.',
    'Agree who may delete boards. Board owners and admins are usually enough.',
    'Export boards that must be kept longer than 30 days after deletion, or use a backup tool.',
    'This app leaves out deleted and archived boards and items by default. Switch them on under Sources only for a one-off review.'
  ] },
  { title: 'Access', items: [
    'Base access on roles and keep individual exceptions to a minimum. The Access tab applies the matrix to everyone in a role.',
    'Give viewer access by default and contributor access only where someone edits the board.',
    'Keep the number of account admins small and review the list each quarter.'
  ] },
  { title: 'Automations', items: [
    'Keep a list of automations and integrations, each with a named owner.',
    'Switch off any automation that nobody owns. Check that those still in use point at columns that exist.',
    'Mark boards that automations write to as log boards on the Rules tab, so their rows are not counted as data issues.'
  ] }
];
const GOV_CAD = {
  daily: { name: 'Daily', time: 'About 5 minutes', intro: 'A short morning check that the solution is running and that nobody is waiting on access.', tasks: [
    { id: 'd-header', title: 'Check the refresh date and failed boards', how: 'Open the Overview tab. The header shows when the data was last refreshed and the Boards scanned card shows any board that failed.', who: 'Platform owner', tab: 'overview' },
    { id: 'd-log', title: 'Read new warnings in the Run log', how: 'Open the Run log tab and read any error or warning from the last refresh. Fix the cause now or add it to the weekly review.', who: 'Platform owner', tab: 'log' },
    { id: 'd-access', title: 'Handle joiner and leaver requests', how: 'Add new starters to their role and remove people who have left, then select Correct all access. Check the Change log for the result.', who: 'Platform owner', tab: 'access' },
    { id: 'd-auto', title: 'Confirm key automations and integrations ran', how: 'Look at the activity log or automation history on the boards that depend on them. Report any failed run to the automation owner.', who: 'Board owners' }
  ] },
  weekly: { name: 'Weekly', time: 'About 30 minutes', intro: 'Refresh the data, then clear the highest value items.', tasks: [
    { id: 'w-refresh', title: 'Refresh the data', how: 'Select Refresh data and keep the window open for about 5 minutes. Afterwards check that every board was read.', who: 'Account admin', tab: 'overview' },
    { id: 'w-owners', title: 'Send follow-ups to the owners with most issues', how: 'Open the Owners tab, choose a person and copy the ready-made message. Ask for the top items to be fixed this week.', who: 'Platform owner', tab: 'owners' },
    { id: 'w-heat', title: 'Review the heat map for new hot spots', how: 'Look for boards that have turned darker since last week. A new project or a recent import is the usual cause.', who: 'Platform owner', tab: 'overview' },
    { id: 'w-new', title: 'Check new boards for naming and board type', how: 'Boards created this week should follow the naming pattern and have a board type on the Setup sub-tab of Access.', who: 'Platform owner', tab: 'access' },
    { id: 'w-warn', title: 'Clear the warnings in the Run log', how: 'Resolve what can be fixed. Record any warning that has to stay and the reason.', who: 'Platform owner', tab: 'log' }
  ] },
  monthly: { name: 'Monthly', time: 'About 1 hour', intro: 'Look at the trend and tidy the rules, labels, access and automations.', tasks: [
    { id: 'm-trend', title: 'Record the totals and compare them with last month', how: 'Write down items with issues and issues found from the Overview tab. The numbers should fall or hold steady.', who: 'Platform owner', tab: 'overview' },
    { id: 'm-rules', title: 'Review the rules and overrides', how: 'On the Rules tab check that required columns still match how teams work. Remove overrides for columns that no longer exist.', who: 'Platform owner', tab: 'rules' },
    { id: 'm-labels', title: 'Fix repeats and label variants at the source', how: 'Merge status labels that mean the same thing and resolve repeated items on the boards. Fixing the board stops the issue returning at the next refresh.', who: 'Board owners', tab: 'items' },
    { id: 'm-access', title: 'Read access from monday and review the Issues view', how: 'Select Read access from monday on the Access tab. Correct anything marked missing, extra or wrong.', who: 'Account admin', tab: 'access' },
    { id: 'm-auto', title: 'Review automations and integrations', how: 'Check each one has an owner and a purpose. Switch off any that nobody uses and look at usage against plan limits.', who: 'Platform owner' },
    { id: 'm-archive', title: 'Archive finished boards and old items', how: 'Archive boards for completed work. Check the trash for anything deleted by mistake while it can still be restored.', who: 'Board owners' }
  ] },
  quarterly: { name: 'Quarterly', time: 'About half a day', intro: 'Confirm that people, access and the solution itself are still right.', tasks: [
    { id: 'q-owners', title: 'Confirm board owners and backups', how: 'Check the owner shown beside each board link. Replace owners who have moved on and add a backup where one is missing.', who: 'Platform owner', tab: 'boards' },
    { id: 'q-roles', title: 'Check role members against joiners, movers and leavers', how: 'Compare the Roles tab against the current people list from HR. Remove leavers and update movers.', who: 'Platform owner and HR', tab: 'access' },
    { id: 'q-admins', title: 'Review account admins and guests', how: 'Keep the admin list short and confirm each guest still needs access. Remove accounts that have not been used.', who: 'Account admin' },
    { id: 'q-matrix', title: 'Check the access matrix alongside the data owners', how: 'Confirm that each role still needs the level shown for each board type. Change the matrix first and then run Correct all access.', who: 'Platform owner and data owners', tab: 'access' },
    { id: 'q-templates', title: 'Review templates and naming for drift', how: 'Open the Boards tab and look for boards named Project Name or outside the pattern. Update the templates if teams have changed how they work.', who: 'Platform owner', tab: 'boards' },
    { id: 'q-api', title: 'Check the app still works and its API version is supported', how: 'monday releases API versions on a regular cycle and retires older ones. Confirm the version this app uses is still supported and the app scopes are unchanged.', who: 'App developer' },
    { id: 'q-restore', title: 'Test a restore', how: 'Restore one archived board and one exported board in a test workspace. This proves the recovery steps work before they are needed.', who: 'Account admin' }
  ] },
  annual: { name: 'Annual', time: 'About 1 day', intro: 'Step back and confirm the design still fits the business.', tasks: [
    { id: 'a-guide', title: 'Review this guide and the review schedule', how: 'Update tasks, owners and timings for how the business works now. Remove tasks nobody finds useful.', who: 'Platform owner' },
    { id: 'a-types', title: 'Review board types and the role matrix with department heads', how: 'Confirm that board types still describe the work and that roles still match responsibilities.', who: 'Platform owner and department heads', tab: 'access' },
    { id: 'a-naming', title: 'Review naming, templates and required fields', how: 'Retire unused templates and agree any changes to the naming pattern and required columns.', who: 'Platform owner', tab: 'rules' },
    { id: 'a-security', title: 'Review security settings', how: 'With IT and the information security lead, check single sign-on, two-step verification, guest rules and audit log retention, where the plan offers them.', who: 'Account admin and IT' },
    { id: 'a-plan', title: 'Review the plan, seats and usage limits', how: 'Compare seats, automation actions and integration actions with real use. Adjust the plan before limits are reached.', who: 'Account admin' },
    { id: 'a-retention', title: 'Review retention and deletion rules for personal data', how: 'Confirm alongside the data protection lead how long data stays in monday.com and who may delete it.', who: 'Data protection lead' },
    { id: 'a-recovery', title: 'Run a full recovery test', how: 'Restore a representative set of boards from export or backup and time it. Record the result and any gaps.', who: 'Account admin and IT' },
    { id: 'a-training', title: 'Refresh training for board owners and new starters', how: 'Share this guide and the app tour with new owners, and update examples that have gone out of date.', who: 'Platform owner' }
  ] }
};
const GOV_ORDER = ['daily', 'weekly', 'monthly', 'quarterly', 'annual'];
function govPeriod(cad, d) {
  const y = d.getFullYear(), m = d.getMonth(), day = d.getDate();
  if (cad === 'daily') return `${y}-${m}-${day}`;
  if (cad === 'weekly') { const w = new Date(y, m, day - ((d.getDay() + 6) % 7)); return `${w.getFullYear()}-${w.getMonth()}-${w.getDate()}`; }
  if (cad === 'monthly') return `${y}-${m}`;
  if (cad === 'quarterly') return `${y}-Q${Math.floor(m / 3)}`;
  return String(y);
}
const govDone = (cad, t) => { const r = S.gov.done[t.id]; return !!r && govPeriod(cad, new Date(r.at)) === govPeriod(cad, new Date()); };
const govCount = cad => { const ts = GOV_CAD[cad].tasks; return { n: ts.filter(t => govDone(cad, t)).length, total: ts.length }; };
const GOV_PERIOD_WORD = { daily: 'today', weekly: 'this week', monthly: 'this month', quarterly: 'this quarter', annual: 'this year' };
async function loadGov() {
  try { S.gov.done = await api('/governance'); S.gov.loaded = true; } catch (e) { S.gov.done = S.gov.done || {}; S.gov.loaded = true; S.gov.error = e.message; }
  if (S.tab === 'governance') render();
}
async function govTick(id, on) {
  const prev = S.gov.done[id];
  if (on) S.gov.done[id] = { at: new Date().toISOString(), by: S.state.user || '' }; else delete S.gov.done[id];
  render();
  try { S.gov.done = await api('/governance', { method: 'POST', body: { id, done: on } }); } catch (e) { if (prev) S.gov.done[id] = prev; else delete S.gov.done[id]; fail(e); }
  render();
}
function govChecklistText(cad) {
  const c = GOV_CAD[cad];
  return `${c.name} tasks (${c.time})\n` + c.tasks.map((t, i) => `${i + 1}. ${t.title}. ${t.how} Owner: ${t.who}.`).join('\n');
}
function governanceView() {
  const g = S.gov, sub = g.sub, admin = !!(S.state.isAdmin && !S.state.demo);
  const hasAccess = typeof accessView === 'function';
  const subs = [['overview', 'Overview']].concat(GOV_ORDER.map(k => [k, GOV_CAD[k].name]));
  const nav = `<div class="flexwrap" style="margin-bottom:14px">${subs.map(([k, v]) => { const c = k === 'overview' ? null : govCount(k); return `<button class="small ${sub === k ? 'on' : ''}" data-a="govsub" data-k="${k}">${v}${c ? ` <span class="faint">${c.n}/${c.total}</span>` : ''}</button>`; }).join('')}</div>`;
  const note = !admin ? '<p class="small muted" style="margin:0 0 12px">Only an account admin can tick tasks. Everyone can see what has been done.</p>' : '';
  const err = g.error ? `<div class="banner warn">Task ticks could not be loaded or saved: ${esc(g.error)}</div>` : '';
  if (sub === 'overview') {
    const tiles = GOV_ORDER.map(k => { const c = govCount(k), p = c.total ? Math.round(100 * c.n / c.total) : 0; return `<div class="card stat" style="cursor:pointer" data-a="govsub" data-k="${k}"><div class="label">${GOV_CAD[k].name}</div><div class="num">${c.n} of ${c.total}</div><div class="bar" style="margin:8px 0"><i style="width:${p}%"></i></div><div class="note">${c.n === c.total ? 'All done ' + GOV_PERIOD_WORD[k] : c.total - c.n + ' still to do ' + GOV_PERIOD_WORD[k]}</div></div>`; }).join('');
    return `${nav}${err}<div class="card"><div class="label">Governance guide</div><h2 style="margin-bottom:6px">Keeping the solution sound for its whole life</h2>
      <p class="muted" style="margin:0 0 10px">This guide sets out the routine that keeps monday.com data accurate, access correct and this app working. It is split by how often each task is done: daily, weekly, monthly, quarterly and annually.</p>
      <p class="muted" style="margin:0">Each tab holds a checklist. Tick a task when it is done. Everyone on the team can see the ticks, and they start again at the beginning of each day, week, month, quarter and year.</p></div>
    <div class="grid g4" style="margin:16px 0;grid-template-columns:repeat(auto-fit,minmax(170px,1fr))">${tiles}</div>
    <div class="card"><div class="label">Roles</div><h2 style="margin-bottom:8px">Who does what</h2>
      <table><tbody>
        <tr><td style="width:170px"><b>Platform owner</b></td><td>Looks after this app, the rules and the day-to-day routine. Usually the monday.com administrator for the business.</td></tr>
        <tr><td><b>Account admin</b></td><td>Runs refreshes and applies access changes. Only account admins can use Refresh data and Correct all access.</td></tr>
        <tr><td><b>Board owners</b></td><td>Fix the issues listed for them and keep their own boards tidy.</td></tr>
        <tr><td><b>Data owners</b></td><td>Decide who needs which level of access to their data.</td></tr>
      </tbody></table></div>
    <div class="card"><div class="label">Principles</div><h2 style="margin-bottom:8px">Recommendations behind the checklists</h2>
      ${GOV_PRINCIPLES.map(p => `<details style="margin:0 0 6px"><summary style="cursor:pointer;font-weight:600;padding:4px 0">${p.title}</summary><ul style="margin:6px 0 8px 18px;padding:0;line-height:1.6">${p.items.map(i => `<li style="margin-bottom:4px">${esc(i)}</li>`).join('')}</ul></details>`).join('')}</div>`;
  }
  const c = GOV_CAD[sub], cnt = govCount(sub);
  const rows = c.tasks.map(t => {
    const r = g.done[t.id], done = govDone(sub, t);
    const status = done ? `<span class="pill green">Done ${esc(ago(r.at))}${r.by ? ' by ' + esc(r.by) : ''}</span>` : r ? `<span class="pill amber">Due again, last done ${esc(when(r.at).split(',')[0])}</span>` : '<span class="pill grey">Not done yet</span>';
    const go = t.tab && (t.tab !== 'access' || hasAccess) ? `<button class="small" data-tab="${t.tab}">Open the ${t.tab === 'log' ? 'Run log' : t.tab.charAt(0).toUpperCase() + t.tab.slice(1)} tab</button>` : '';
    return `<tr><td style="width:34px;vertical-align:top"><input type="checkbox" data-a="govtick" data-id="${t.id}" ${done ? 'checked' : ''} ${admin ? '' : 'disabled'} aria-label="Mark done: ${esc(t.title)}"></td>
      <td><b>${esc(t.title)}</b><div class="small muted" style="margin:3px 0">${esc(t.how)}</div><div class="small faint">Owner: ${esc(t.who)}</div></td>
      <td style="width:230px;vertical-align:top">${status}<div style="margin-top:6px">${go}</div></td></tr>`;
  }).join('');
  return `${nav}${err}<div class="card"><div class="spread"><div><div class="label">${c.name} tasks</div><h2 style="margin-bottom:4px">${cnt.n} of ${cnt.total} done ${GOV_PERIOD_WORD[sub]}</h2><p class="muted" style="margin:0">${esc(c.intro)} ${esc(c.time)}.</p></div>
    <button class="small" data-a="govcopy" data-k="${sub}">Copy checklist</button></div>
    <div class="bar big" style="margin:12px 0"><i style="width:${cnt.total ? Math.round(100 * cnt.n / cnt.total) : 0}%"></i></div>${note}
    <table><tbody>${rows}</tbody></table></div>`;
}

function logHtml() {
  const L = S.log;
  if (!L) return '<div class="empty">Loading the run log</div>';
  const sc = L.scan;
  const entries = (L.log || []).filter(e => S.logLevel === 'all' || e.level === S.logLevel);
  return diagHtml() + `<div class="card"><div class="spread"><div><div class="label">Last scan</div><h2>${sc ? esc(sc.status) : 'No scan yet'}${sc ? ` <span class="faint small">${esc(sc.trigger)}, started ${esc(when(sc.startedAt))}</span>` : ''}</h2></div><div class="row"><button data-a="reloadlog">Reload</button><button data-a="copy" data-t="log">Copy full log</button><button data-a="download">Download log</button></div></div>
    ${S.state.rules.verbose ? '' : '<div class="small muted" style="margin-top:6px">Verbose logging is off. Switch it on in the Rules tab to record every API call and board result in the next scan.</div>'}
    ${sc ? `<div class="small muted" style="margin-top:6px">${sc.errors} ${sc.errors === 1 ? 'error' : 'errors'}, ${sc.warnings} ${sc.warnings === 1 ? 'warning' : 'warnings'}, ${num(sc.apiCalls)} API calls${sc.finishedAt ? ', finished ' + esc(when(sc.finishedAt)) : ''}</div>` : ''}</div>
    <div class="flexwrap" style="margin:14px 0 6px">${['all', 'error', 'warn', 'info', 'debug'].map(l => `<button class="small ${S.logLevel === l ? 'on' : ''}" data-a="loglevel" data-l="${l}">${l === 'all' ? 'All' : l === 'error' ? 'Errors' : l === 'warn' ? 'Warnings' : l === 'info' ? 'Info' : 'Debug'}</button>`).join('')}<span class="muted small">${entries.length} entries</span></div>
    <div class="card">${entries.length ? entries.map(e => `<div class="logrow"><span class="pill ${e.level === 'error' ? 'red' : e.level === 'warn' ? 'amber' : e.level === 'debug' ? '' : 'grey'}">${esc(e.level)}</span> <span class="faint small">${esc(when(e.t))}</span> ${esc(e.msg)}${e.detail ? `<details><summary>Full detail and suggested fix</summary><pre class="detail">${esc(e.detail)}</pre></details>` : ''}</div>`).join('') : '<div class="muted">No log entries match this filter.</div>'}</div>`;
}

function body() {
  if (!S.snap) {
    const run = S.state.scan && S.state.scan.status === 'running';
    return `<div class="card empty"><h2>No data yet</h2><p>${run ? 'The first scan is running. This page updates when it finishes.' : S.state.isAdmin ? 'Select Refresh data to run the first scan of the workspace.' : 'An admin needs to run the first scan.'}</p></div>`;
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
  if (!S.state) { app.innerHTML = bootHtml() + (S.toast ? errBox() : ''); return; }
  const ae = document.activeElement;
  const keepName = ae && ae.tagName === 'INPUT' && ['text', 'search', 'password'].includes(ae.type) ? ae.getAttribute('data-a') : null;
  const pos = keepName ? ae.selectionStart : 0;
  let main;
  if (S.tab === 'sources') main = sourcesView();
  else if (S.tab === 'rules') main = rulesView();
  else if (S.tab === 'governance') main = governanceView();
  else if (S.tab === 'log') main = logHtml();
  else if (S.tab === 'access') main = accessView();
  else main = body();
  app.innerHTML = `<div id="topbar">${topbarHtml()}</div>` + header() + storageBanner() + progress() + staleBanner() + (S.tab === 'overview' || S.tab === 'boards' || S.tab === 'owners' || S.tab === 'items' ? ruleBanner() : '') + tabs() + main + rbModal() + (S.toast ? errBox() : '');
  if (keepName) { const el = app.querySelector(`[data-a="${keepName}"]`); if (el) { el.focus(); el.setSelectionRange(pos, pos); } }
  tourMaybeStart();
}
function errBox() {
  const t = S.toast;
  return `<div class="toast"><div class="banner ${t.kind === 'err' ? 'err' : 'info'}" style="margin:0"><div class="spread"><b>${esc(t.msg)}</b><button class="link" data-a="dismiss">Close</button></div>${t.detail ? `<details open><summary>Details</summary><pre>${esc(t.detail)}</pre></details>` : ''}</div></div>`;
}
