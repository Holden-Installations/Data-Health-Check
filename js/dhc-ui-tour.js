/* Data Health Check — dhc-ui-tour.js
 * The guided tour.
 */
'use strict';

// ---- Guided tour ------------------------------------------------------------------------------
const TOUR_KEY = 'dhc-tour-seen';
let tourSeenMem = false;
const tourSeen = () => { try { return tourSeenMem || localStorage.getItem(TOUR_KEY) === '1'; } catch (e) { return tourSeenMem; } };
const tourMarkSeen = () => { tourSeenMem = true; try { localStorage.setItem(TOUR_KEY, '1'); } catch (e) { /* storage can be blocked */ } };
const tourTo = (tab, sub) => () => {
  S.tab = tab; S.boardId = null; S.ownerKey = null; S.q = '';
  if (tab === 'access' && typeof S.rb !== 'undefined') { S.rb.sub = sub || 'issues'; if (!S.rb.data) loadRbac(); }
  if (tab === 'governance' && !S.gov.loaded) loadGov();
  render();
};
const afterTabs = () => { const t = document.querySelector('.tabs'); return t ? t.nextElementSibling : null; };
const q1 = sel => () => document.querySelector(sel);

function tourSteps() {
  const hasAccess = !!document.querySelector('[data-tab="access"]');
  const steps = [
    { go: tourTo('overview'), title: 'Welcome to Data Health Check', text: 'This app reviews every board in the workspace for empty values, repeats, odd numbers and other gaps. It then shows who owns the items that need fixing. The tour takes about two minutes.' },
    { el: q1('.top'), title: 'Refreshing the data', text: 'The header shows when the data was last refreshed. The results are saved for 7 days. They only update when an admin selects Refresh data, which rescans every board and takes about 5 minutes.' },
    { el: q1('.tabs'), title: 'The tabs', text: 'Overview gives the totals. Boards and Owners show where to look. Items lists each record to fix. Sources and Rules control what is checked.' },
    { el: afterTabs, title: 'Overview', text: 'These cards show how many items are clean and how the issues split by type.' },
    { el: () => { const h = document.querySelector('.hmname'); return h ? h.closest('.card') : null; }, title: 'Heat map', text: 'Each row is a board and each column a type of check. Darker cells hold more issues. Select a row to open the board in this app, or Open to go to it in monday.' },
    { go: tourTo('boards'), el: afterTabs, title: 'Boards', text: 'Every board appears here with its owner, its item count and its issue count. Select a board to see its columns and the checks run on each one.' },
    { go: tourTo('owners'), el: afterTabs, title: 'Owners', text: 'Issues are grouped by the person responsible. Select a person for a ready-made follow-up message you can copy. The source column shows how each owner was found.' },
    { go: tourTo('items'), el: afterTabs, title: 'Items', text: 'This is the full list of items with issues. Filter by type, board or owner, and select an item name to open it in monday.' }
  ];
  if (hasAccess) steps.push(
    { go: tourTo('access', 'issues'), el: q1('.mx-wrap'), title: 'Access: issues', text: 'Each row is a person and each column is a board type. The colour shows how their access compares with what their roles need. Hover over any cell for an explanation.' },
    { el: q1('button[data-a="rbfull"]'), title: 'Correct all access', text: 'This button sets every mapped person to the access their roles need. You review the exact changes first, and nothing changes in monday until you apply them.' },
    { go: tourTo('access', 'roles'), el: afterTabs, title: 'Access: roles', text: 'Add people to each role here. A role can hold several people, and a person can hold several roles. They get the highest level any of their roles allows.' },
    { go: tourTo('access', 'matrix'), el: q1('.mx-wrap'), title: 'Access: matrix', text: 'The matrix sets what each role needs on each board type. Green is read and write, amber is read only and red is no access. Pick a brush, click cells, then review and apply.' },
    { go: tourTo('access', 'people'), el: afterTabs, title: 'Access: by person', text: 'Choose a person to see every board they can reach. You can correct that person alone, or set them differently on a single board.' },
    { go: tourTo('access', 'setup'), el: afterTabs, title: 'Access: setup', text: 'Give each monday board a board type here. The matrix only covers boards that have a type. Boards named like 2026-001 | Project are matched automatically.' },
    { go: tourTo('access', 'changes'), el: afterTabs, title: 'Access: change log', text: 'Every change made from this app is recorded here, with who made it and the result. You can download the log as a CSV file.' }
  );
  steps.push(
    { go: tourTo('sources'), el: afterTabs, title: 'Sources', text: 'Choose which workspaces and boards are checked. You can switch a board off, add one from another workspace or include deleted and archived content, which is off by default.' },
    { go: tourTo('rules'), el: afterTabs, title: 'Rules', text: 'Mark columns as required, ignored or part of a key. Switch on verbose logging to record every call to monday in the next refresh.' },
    { go: tourTo('governance'), el: afterTabs, title: 'Governance guide', text: 'A routine for keeping the solution sound. It has daily, weekly, monthly, quarterly and annual checklists. An admin ticks each task when it is done.' },
    { go: tourTo('log'), el: afterTabs, title: 'Run log', text: 'Every warning and error from the last refresh is listed here with a suggested fix. If something is not loading, the diagnostics card shows which step is stuck.' },
    { go: tourTo('overview'), title: 'That is the tour', text: 'You can take it again at any time with Take the tour in the header.' }
  );
  return steps;
}

const TOUR = { i: -1, steps: [], timer: null, nodes: null };
function tourStart() {
  if (TOUR.nodes) return;
  TOUR.steps = tourSteps(); TOUR.i = -1;
  const blocker = document.createElement('div'); blocker.className = 'tour-block';
  const spot = document.createElement('div'); spot.className = 'tour-spot';
  const card = document.createElement('div'); card.className = 'tour-card'; card.setAttribute('role', 'dialog'); card.setAttribute('aria-label', 'Guided tour');
  for (const n of [blocker, spot, card]) document.documentElement.appendChild(n);
  TOUR.nodes = { blocker, spot, card };
  card.addEventListener('click', ev => {
    const a = ev.target.closest('[data-tour]'); if (!a) return;
    if (a.dataset.tour === 'next') tourShow(TOUR.i + 1);
    else if (a.dataset.tour === 'back') tourShow(TOUR.i - 1);
    else tourEnd();
  });
  document.addEventListener('keydown', tourKey);
  window.addEventListener('resize', tourPlace);
  TOUR.timer = setInterval(tourPlace, 400);
  tourShow(0);
}
function tourKey(ev) {
  if (!TOUR.nodes) return;
  if (ev.key === 'Escape') tourEnd();
  else if (ev.key === 'ArrowRight' || ev.key === 'Enter') { ev.preventDefault(); tourShow(TOUR.i + 1); }
  else if (ev.key === 'ArrowLeft') tourShow(TOUR.i - 1);
}
function tourEnd() {
  if (!TOUR.nodes) return;
  for (const n of Object.values(TOUR.nodes)) n.remove();
  TOUR.nodes = null; clearInterval(TOUR.timer);
  document.removeEventListener('keydown', tourKey); window.removeEventListener('resize', tourPlace);
  tourMarkSeen();
}
function tourShow(i) {
  if (!TOUR.nodes) return;
  if (i >= TOUR.steps.length) { tourEnd(); return; }
  TOUR.i = Math.max(0, i);
  const st = TOUR.steps[TOUR.i], last = TOUR.i === TOUR.steps.length - 1;
  if (st.go) st.go();
  TOUR.nodes.card.innerHTML = `<div class="tour-count">Step ${TOUR.i + 1} of ${TOUR.steps.length}</div><h3>${esc(st.title)}</h3><p>${esc(st.text)}</p>
    <div class="tour-actions"><button class="link" data-tour="end">${last ? 'Close' : 'Skip tour'}</button><span class="tour-btns">${TOUR.i > 0 ? '<button data-tour="back">Back</button>' : ''}<button class="primary" data-tour="next">${last ? 'Finish' : 'Next'}</button></span></div>`;
  TOUR.scrolled = -1;
  let tries = 0;
  const wait = () => {
    if (!TOUR.nodes || TOUR.i !== i) return;
    const el = st.el ? st.el() : null;
    if (el || !st.el || ++tries > 15) { tourPlace(true); return; }
    setTimeout(wait, 100);
  };
  setTimeout(wait, 60);
}
function tourPlace(scroll) {
  if (!TOUR.nodes) return;
  const st = TOUR.steps[TOUR.i]; if (!st) return;
  const { spot, card } = TOUR.nodes;
  let el = null; try { el = st.el ? st.el() : null; } catch (e) { el = null; }
  const vw = window.innerWidth, vh = window.innerHeight, cw = Math.min(360, vw - 24);
  card.style.width = cw + 'px';
  if (!el) {
    spot.style.display = 'none';
    card.style.left = Math.max(12, (vw - cw) / 2) + 'px'; card.style.top = Math.max(12, (vh - card.offsetHeight) / 3) + 'px';
    return;
  }
  if (scroll === true && TOUR.scrolled !== TOUR.i) { TOUR.scrolled = TOUR.i; el.scrollIntoView({ block: el.getBoundingClientRect().height > vh * 0.6 ? 'start' : 'center' }); }
  const r = el.getBoundingClientRect(), pad = 6;
  const top = Math.max(0, r.top - pad), height = Math.min(vh - top, r.height + pad * 2);
  Object.assign(spot.style, { display: 'block', left: Math.max(0, r.left - pad) + 'px', top: top + 'px', width: Math.min(vw, r.width + pad * 2) + 'px', height: height + 'px' });
  const ch = card.offsetHeight;
  let x = Math.min(Math.max(12, r.left), vw - cw - 12), y;
  if (r.bottom + pad + ch + 14 < vh) y = r.bottom + pad + 12;
  else if (r.top - pad - ch - 14 > 0) y = r.top - pad - ch - 12;
  else { y = vh - ch - 20; x = vw - cw - 20; }
  card.style.left = x + 'px'; card.style.top = y + 'px';
}
function tourMaybeStart() {
  if (TOUR.nodes || tourSeen() || !S.state || S.toast) return;
  if (typeof navigator !== 'undefined' && navigator.webdriver) return;
  tourSeenMem = true;
  setTimeout(tourStart, 1200);
}
