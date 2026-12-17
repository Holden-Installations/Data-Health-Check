/* Data Health Check — dhc-ui-events.js
 * Clicks, inputs, the run log tools, error capture, and start-up. Loaded last.
 */
'use strict';

// ---- events ----------------------------------------------------------------------------------
function boardUrl(id) {
  const slug = S.snap && S.snap.account && S.snap.account.slug;
  return slug && /^\d+$/.test(String(id)) ? `https://${slug}.monday.com/boards/${id}` : '';
}
function ownersOf(id) {
  const b = (derive().boardById || {})[id] || (S.snap && S.snap.boards || []).find(x => String(x.id) === String(id));
  const names = b && (b.boardOwners || []).map(o => niceName(o.name)).filter(Boolean);
  return names && names.length ? `Owner: ${names.join(', ')}` : 'No board owner';
}
function blink(id, label) {
  const u = boardUrl(id);
  return u ? `<a class="blink" href="${esc(u)}" target="_blank" rel="noopener" title="Open this board in monday">${esc(label || 'Open in monday')}</a>` : '';
}
function openLink(url) {
  let w = null;
  try { w = window.open(url, '_blank', 'noopener'); } catch (e) { w = null; }
  if (!w) { try { if (window.B && window.B.openLink) window.B.openLink(url); else if (typeof monday !== 'undefined' && monday) monday.execute('openLinkInTab', { url }); } catch (e) { /* ignore */ } }
}
function openItem(b, i) { window.B.openItem(b, i); }
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast('ok', 'Copied to the clipboard.'); }
  catch (e) { const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); toast('ok', 'Copied to the clipboard.'); } catch (e2) { toast('err', 'Could not copy. Select the text and copy it manually.'); } ta.remove(); }
}

function buildLogText() {
  const L = S.log || { log: [], scan: null }, st = S.state, sn = S.snap;
  const lines = [
    `${APP_NAME} run log`,
    `Generated: ${new Date().toISOString()}`,
    `Browser: ${navigator.userAgent}`,
    `Mode: ${st.demo ? 'demo' : 'live'}; admin: ${st.isAdmin}; verbose logging: ${st.rules.verbose ? 'on' : 'off'}`,
    `Scan: ${L.scan ? JSON.stringify(L.scan) : 'none'}`,
    `Snapshot: ${sn ? `generated ${sn.generatedAt}, ${sn.totals.boards} boards, ${sn.totals.items} items, ${sn.totals.itemsFlagged} items with issues` : 'none'}`
  ];
  const bad = sn ? sn.boards.filter(b => b.status === 'FAILED' || b.status === 'PARTIAL') : [];
  if (bad.length) { lines.push('', 'Boards that were not read in full:'); for (const b of bad) lines.push(`- ${b.name} (${b.id}): ${b.status}`, b.error ? b.error.replace(/^/gm, '    ') : ''); }
  if (S.clientErrors.length) { lines.push('', 'Errors in this browser window:'); for (const e of S.clientErrors) lines.push(`- ${e.t} ${e.msg}`, e.stack ? e.stack.replace(/^/gm, '    ') : ''); }
  lines.push('', 'Log entries:');
  for (const e of L.log || []) lines.push(`${e.t} [${e.level}] ${e.msg}${e.detail ? '\n' + e.detail.replace(/^/gm, '    ') : ''}`);
  return lines.join('\n');
}
function downloadLog() {
  const text = buildLogText();
  try {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    a.download = `${APP_NAME.toLowerCase().replace(/\s+/g, '-')}-run-log-${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(a); a.click(); a.remove();
    toast('ok', 'Log downloaded; if your browser blocked the download, use Copy full log instead.');
  } catch (e) { copyText(text); }
}
function recordClientError(msg, stack) {
  S.clientErrors.push({ t: new Date().toISOString(), msg: String(msg), stack: stack ? String(stack) : '' });
  toast('err', 'Unexpected error in the app: ' + msg, stack ? String(stack) : undefined);
}
window.addEventListener('error', ev => recordClientError(ev.message, ev.error && ev.error.stack));
window.addEventListener('unhandledrejection', ev => recordClientError((ev.reason && ev.reason.message) || ev.reason, ev.reason && ev.reason.stack));
async function loadLog() { try { S.log = await api('/log'); S.diag = await api('/diag'); } catch (e) { fail(e); } render(); }

document.addEventListener('click', async ev => {
  const lk = ev.target.closest('a.blink');
  if (lk) { ev.preventDefault(); ev.stopPropagation(); openLink(lk.href); return; }
  const t = ev.target.closest('[data-a],[data-tab],[data-board],[data-owner],[data-open],[data-ov],[data-mx],[data-mxrow],[data-mxcol]');
  if (!t) return;
  const a0 = t.dataset.a;
  if (a0 === 'govtick') return;
  try {
    if (a0 === 'govsub') { S.gov.sub = t.dataset.k; return render(); }
    if (a0 === 'govcopy') { return copyText(govChecklistText(t.dataset.k)); }
    if (t.dataset.tab) { S.tab = t.dataset.tab; S.boardId = null; S.ownerKey = null; S.q = ''; if (S.tab === 'governance') { render(); if (!S.gov.loaded) loadGov(); return; } if (S.tab === 'log') { S.log = null; render(); loadLog(); return; } if (S.tab === 'access') { render(); loadRbac(); return; } return render(); }
    if (t.dataset.board) { S.tab = 'boards'; S.boardId = t.dataset.board; return render(); }
    if (t.dataset.owner) { S.tab = 'owners'; S.ownerKey = t.dataset.owner; return render(); }
    if (t.dataset.open) return openItem(t.dataset.b, t.dataset.open);
    if (t.dataset.ov) {
      const on = !t.dataset.off && !t.classList.contains('on');
      S.state.rules = await api('/rules/override', { method: 'POST', body: { boardId: t.dataset.b, columnId: t.dataset.c, action: t.dataset.ov, on } });
      return render();
    }
    if (t.dataset.a === 'tour') { tourStart(); return; }
    if (await rbClick(t)) return;
    const a = t.dataset.a;
    if (a === 'dismiss') { S.toast = null; return render(); }
    if (a === 'back') { S.boardId = null; S.ownerKey = null; return render(); }
    if (a === 'askrefresh') { S.confirm = true; return render(); }
    if (a === 'noconfirm') { S.confirm = false; return render(); }
    if (a === 'refresh') {
      S.confirm = false;
      const r = await api('/refresh', { method: 'POST' });
      if (!r.started) { toast('err', r.reason || 'The refresh did not start.'); return; }
      S.state.scan = r.state; lastRun = true; render(); return;
    }
    if (a === 'cancel') { await api('/refresh/cancel', { method: 'POST' }); await loadAll(); return; }
    if (a === 'sugg') { S.suggested = t.checked; derived = null; return render(); }
    if (a === 'prev') { S.page = Math.max(0, S.page - 1); return render(); }
    if (a === 'next') { S.page++; return render(); }
    if (a === 'copy') { return copyText(t.dataset.t === 'msg' ? document.getElementById('msg').value : buildLogText()); }
    if (a === 'verbose') { const on = t.checked; S.state.rules = await api('/rules', { method: 'POST', body: { verbose: on } }); return render(); }
    if (a === 'download') { return downloadLog(); }
    if (a === 'heatmetric') { S.heat.metric = t.dataset.m; return render(); }
    if (a === 'heatall') { S.heat.all = !S.heat.all; return render(); }
    if (a === 'loglevel') { S.logLevel = t.dataset.l; return render(); }
    if (a === 'reloadlog') { return loadLog(); }
    if (a === 'addws') {
      const id = document.getElementById('wsid').value.trim();
      S.wsLookup = await api('/workspaces/lookup', { method: 'POST', body: { id } });
      if (!S.srcDraft.workspaceIds.includes(S.wsLookup.id)) S.srcDraft.workspaceIds.push(S.wsLookup.id);
      S.srcDirty = true; return render();
    }
    if (a === 'rmws') { S.srcDraft.workspaceIds = S.srcDraft.workspaceIds.filter(x => x !== t.dataset.id); S.srcDirty = true; return render(); }
    if (a === 'addboard') {
      const q = document.getElementById('bid').value.trim();
      S.lookup = await api('/boards/lookup?q=' + encodeURIComponent(q));
      const d = S.srcDraft; d.excludeBoardIds = d.excludeBoardIds.filter(x => x !== S.lookup.id);
      const inCat = S.snap && S.snap.catalog.some(b => b.id === S.lookup.id);
      if (!inCat && !d.includeBoardIds.includes(S.lookup.id)) d.includeBoardIds.push(S.lookup.id);
      S.srcDirty = true; return render();
    }
    if (a === 'rmboard') { S.srcDraft.includeBoardIds = S.srcDraft.includeBoardIds.filter(x => x !== t.dataset.id); S.srcDirty = true; return render(); }
    if (a === 'toggleboard') {
      const d = S.srcDraft, id = t.dataset.id;
      d.excludeBoardIds = d.excludeBoardIds.includes(id) ? d.excludeBoardIds.filter(x => x !== id) : [...d.excludeBoardIds, id];
      S.srcDirty = true; return render();
    }
    if (a === 'savesrc') { S.state.sources = await api('/sources', { method: 'POST', body: S.srcDraft }); S.srcDraft = null; S.srcDirty = false; toast('ok', 'Sources saved; the next refresh applies them.'); return; }
    if (a === 'togglelog') {
      const r = S.ruleDraft, id = t.dataset.id; r.logBoardIds = (r.logBoardIds || []).includes(id) ? r.logBoardIds.filter(x => x !== id) : [...(r.logBoardIds || []), id]; return render();
    }
    if (a === 'saverules') {
      const r = S.ruleDraft;
      S.state.rules = await api('/rules', { method: 'POST', body: { suggestThreshold: r.suggestThreshold, suggestMinItems: r.suggestMinItems, outlierMinN: r.outlierMinN, iqrMultiplier: r.iqrMultiplier, staleDays: r.staleDays, logBoardIds: r.logBoardIds } });
      S.ruleDraft = null; toast('ok', 'Rules saved; the next refresh applies them.'); return;
    }
  } catch (e) { fail(e); }
});
document.addEventListener('input', ev => {
  const t = ev.target;
  if (rbInput(t)) return;
  if (t.dataset.a === 'q') { S.q = t.value; S.page = 0; render(); }
  if (t.dataset.rule && S.ruleDraft) S.ruleDraft[t.dataset.rule] = t.value;
});
document.addEventListener('change', ev => {
  const t = ev.target;
  if (rbChange(t)) return;
  if (t.dataset.a === 'fType') { S.fType = t.value; S.page = 0; render(); }
  if (t.dataset.a === 'fBoard') { S.fBoard = t.value; S.page = 0; render(); }
  if (t.dataset.a === 'fOwner') { S.fOwner = t.value; S.page = 0; render(); }
  if (t.dataset.a === 'sugg') { S.suggested = t.checked; derived = null; render(); }
  if (t.dataset.a === 'govtick') govTick(t.dataset.id, t.checked);
  if (t.dataset.a === 'inactive') { const d = S.srcDraft || (S.srcDraft = JSON.parse(JSON.stringify(S.state.sources))); d.includeInactive = t.checked; S.srcDirty = true; render(); }
});

(async function boot() {
  try { await window.B.init(); } catch (e) { AM.reportLoadFailure(e, 'The app could not start'); toast('err', 'The app could not start: ' + e.message, e.stack); }
  subscribe();
  window.B.onRbacProgress(p => { S.rb.progress = p; if (p && p.kind === 'apply') S.rb.applyProgress = p; if (p && p.status !== 'running' && p.kind === 'refresh' && S.tab === 'access' && !(S.rb.modal && S.rb.modal.applied)) loadRbac(); else render(); });
  loadAll();
})();
