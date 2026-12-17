/* Data Health Check — dhc-ui-core.js
 * Screen state, labels, formatting helpers and data loading.
 */
'use strict';

const SCAN_LOG_VERBOSE = 2500;
const APP_NAME = 'Data Health Check'; // change this one line to rename the app
const TYPES = ['Null', 'Duplicate', 'Outlier', 'Format', 'DateRange', 'Timeline', 'Label', 'InactiveOwner'];
const TYPE_LABEL = { Null: 'Missing values', Duplicate: 'Duplicates', Outlier: 'Outliers', Format: 'Format', DateRange: 'Date typos', Timeline: 'Timelines', Label: 'Label variants', InactiveOwner: 'Inactive owners' };
const TYPE_HELP = { Null: 'Empty where the column is normally filled', Duplicate: 'Same name or key as another item', Outlier: 'Number or date unlike the rest of its column', Format: 'Value in a different format from the rest of its column', DateRange: 'Date far in the past or future', Timeline: 'End date before start date', Label: 'Different spelling of the same label', InactiveOwner: 'Assigned to a deactivated user' };
const HEAT_LABEL = { Null: 'Missing', Duplicate: 'Duplicates', Outlier: 'Outliers', Format: 'Format', DateRange: 'Dates', Timeline: 'Timelines', Label: 'Labels', InactiveOwner: 'Inactive' };
const SRC_LABEL = { column: 'owner column', parent: 'parent item', board: 'board owner', creator: 'item creator', none: 'nobody' };

const S = { state: null, snap: null, tab: 'overview', suggested: false, gov: { sub: 'overview', done: {}, loaded: false }, boardId: null, ownerKey: null, q: '', fType: '', fBoard: '', fOwner: '', page: 0, logLevel: 'all', heat: { metric: 'count', all: false }, clientErrors: [], toast: null, confirm: false, busy: false, srcDraft: null, srcDirty: false, lookup: null, wsLookup: null, ruleDraft: null, log: null, msgFor: null };
let derived = null, lastRun = false;

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDur = sec => { sec = Math.max(0, Math.round(sec)); if (sec < 60) return sec + ' s'; const m = Math.floor(sec / 60); return m + ' min ' + String(sec % 60).padStart(2, '0') + ' s'; };
const num = n => (n == null ? '' : Number(n).toLocaleString('en-IE'));
const when = iso => (iso ? new Date(iso).toLocaleString('en-IE', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'never');
const ago = iso => { if (!iso) return 'never'; const m = Math.round((Date.now() - new Date(iso)) / 60000); if (m < 2) return 'just now'; if (m < 120) return m + ' min ago'; const h = Math.round(m / 60); if (h < 48) return h + ' h ago'; return Math.round(h / 24) + ' days ago'; };

function api(path, opts = {}) { return window.B.route(path, opts); }
function toast(kind, msg, detail) { S.toast = { kind, msg, detail }; render(); if (kind !== 'err') setTimeout(() => { if (S.toast && S.toast.msg === msg) { S.toast = null; render(); } }, 5000); }
const fail = e => toast('err', e.message, e.detail);

// ---- data ------------------------------------------------------------------------------------
function derive() {
  const snap = S.snap;
  if (!snap) return null;
  const key = snap.generatedAt + '|' + S.suggested;
  if (derived && derived.key === key) return derived;
  const vis = f => S.suggested || f.s !== 'suggested';
  const items = [];
  const byType = {}, perBoard = {}, perOwner = {};
  let issues = 0, hidden = 0;
  for (const it of snap.items) {
    const vf = it.f.filter(vis);
    hidden += it.f.length - vf.length;
    if (!vf.length) continue;
    items.push({ ...it, vf });
    issues += vf.length;
    const pb = perBoard[it.b] || (perBoard[it.b] = { issues: 0, items: 0, byType: {} });
    pb.items++; pb.issues += vf.length;
    for (const f of vf) { byType[f.t] = (byType[f.t] || 0) + 1; pb.byType[f.t] = (pb.byType[f.t] || 0) + 1; }
    for (const o of it.o) {
      const po = perOwner[o] || (perOwner[o] = { issues: 0, items: 0, byType: {}, src: {} });
      po.items++; po.issues += vf.length; po.src[it.os] = (po.src[it.os] || 0) + 1;
      for (const f of vf) po.byType[f.t] = (po.byType[f.t] || 0) + 1;
    }
  }
  items.sort((a, b) => b.vf.length - a.vf.length);
  const boardById = Object.fromEntries(snap.boards.map(b => [b.id, b]));
  derived = { key, items, byType, perBoard, perOwner, issues, hidden, boardById };
  return derived;
}
// A person with only an email address on their account is shown as Firstname Lastname.
// niceName() is defined in dhc-access.js (the screen had an identical copy).
function tidyNames(sn) {
  for (const o of Object.values(sn.owners || {})) if (o && o.name) o.name = niceName(o.name);
  for (const b of sn.boards || []) for (const o of b.boardOwners || []) if (o && o.name) o.name = niceName(o.name);
  return sn;
}
const ownerName = k => (S.snap.owners[k] ? S.snap.owners[k].name : k);

setInterval(() => { const el = document.getElementById('progress'); if (el && S.state && S.state.scan && S.state.scan.status === 'running') el.innerHTML = progressInner(); const tb = document.getElementById('topbar'); if (tb) tb.innerHTML = topbarHtml(); }, 1000);
async function loadAll() {
  try {
    S.state = await api('/state');
    if (S.state.snapshot) { try { S.snap = tidyNames(await api('/snapshot')); derived = null; } catch (e) { if (e.status !== 404) throw e; } }
    S.srcDraft = null; S.ruleDraft = null;
  } catch (e) { AM.reportLoadFailure(e, "Couldn't load the Data Health Check"); fail(e); }
  render();

}
function subscribe() {
  window.B.onProgress(sc => {
    if (!S.state) return;
    S.state.scan = sc;
    const run = sc.status === 'running';
    if (lastRun && !run) { lastRun = run; loadAll(); } else { lastRun = run; render(); }
  });
}
