/* Data Health Check — dhc-ui-diagnostics.js
 * Hover explanations, and the start-up checklist and diagnostics.
 */
'use strict';

// ---- Hover explanations --------------------------------------------------------------------------
(function () {
  const tip = document.createElement('div');
  tip.className = 'tipbox'; tip.style.display = 'none';
  document.documentElement.appendChild(tip);
  const hide = () => { tip.style.display = 'none'; };
  document.addEventListener('mouseover', ev => {
    const t = ev.target.closest && ev.target.closest('[data-tip]');
    if (!t) { hide(); return; }
    tip.textContent = t.dataset.tip; tip.style.display = 'block';
    const r = t.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.left = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), window.innerWidth - w - 8) + 'px';
    tip.style.top = (r.top - h - 8 < 8 ? r.bottom + 8 : r.top - h - 8) + 'px';
  });
  document.addEventListener('scroll', hide, true);
  document.addEventListener('click', hide, true);
})();

// ---- Startup checklist and diagnostics ---------------------------------------------------------
const T0 = Date.now();
S.diag = null; S.selftest = null;
setInterval(() => { if (!S.state) render(); }, 1000);

function diagText() {
  const d = S.diag || {}, lines = [`${APP_NAME} diagnostics`, `Generated: ${new Date().toISOString()}`, `Browser: ${navigator.userAgent}`, `Environment: ${JSON.stringify(d.env || {})}`, '', 'Startup steps:'];
  for (const b of (d.boot || window.B.boot())) lines.push(`- ${b.label}: ${b.status}${b.ms != null ? ` in ${b.ms} ms` : ''}${b.error ? `\n    ${b.error}` : ''}`);
  if (S.selftest) { lines.push('', 'Self-test:'); for (const r of S.selftest) lines.push(`- ${r.ok ? 'OK' : 'FAILED'} ${r.name} (${r.ms} ms): ${r.detail}`); }
  lines.push('', 'Waiting on monday right now:'); for (const p of (d.pending || [])) lines.push(`- ${p.what}, ${Math.round(p.waitedMs / 1000)} s`);
  lines.push('', 'Recent calls:'); for (const t of (d.trace || [])) lines.push(`- ${t.t} ${t.ok ? 'ok' : 'FAILED'} ${t.what} (${t.ms} ms)${t.error ? ' ' + t.error : ''}`);
  return lines.join('\n');
}
function stepRows(steps) {
  return steps.map(b => `<tr><td>${b.status === 'ok' ? '<span class="pill green">Done</span>' : b.status === 'failed' ? '<span class="pill red">Failed</span>' : '<span class="pill amber">Waiting</span>'}</td><td>${esc(b.label)}${b.error ? `<div class="small" style="color:var(--red)">${esc(b.error)}</div>` : ''}</td><td class="muted small">${b.status === 'running' ? Math.round((Date.now() - b.t0) / 1000) + ' s so far' : (b.ms != null ? b.ms + ' ms' : '')}</td></tr>`).join('');
}
function testRows() {
  if (!S.selftest) return '';
  return `<table style="margin-top:10px"><tbody>${S.selftest.map(r => `<tr><td>${r.ok ? '<span class="pill green">OK</span>' : '<span class="pill red">Failed</span>'}</td><td>${esc(r.name)}</td><td class="muted small">${r.ms} ms</td><td class="small">${esc(r.detail)}</td></tr>`).join('')}</tbody></table>`;
}
function bootHtml() {
  const steps = window.B.boot(), el = Math.round((Date.now() - T0) / 1000);
  return `<div class="card" style="margin:48px auto;max-width:720px"><h2>Starting ${esc(APP_NAME)}</h2><p class="muted" style="margin:6px 0 10px">${el} s so far. Each step is checked, so a stall shows here.</p>
    <table><tbody>${steps.length ? stepRows(steps) : '<tr><td colspan="3" class="muted">Waiting for the first step.</td></tr>'}</tbody></table>
    ${el > 10 ? '<div class="banner warn" style="margin-top:12px">This is taking longer than normal. Run the diagnostics to see which part of monday is not answering, then copy the result.</div>' : ''}
    <div class="row" style="margin-top:12px"><button class="primary" data-a="rbselftest">Run diagnostics</button><button data-a="rbdiagcopy">Copy diagnostics</button></div>${testRows()}</div>`;
}
function diagHtml() {
  const d = S.diag;
  if (!d) return '';
  return `<div class="card" style="margin-bottom:16px"><div class="spread"><div><div class="label">Diagnostics</div><h2>Connection to monday</h2></div><div class="row"><button class="small" data-a="rbselftest">Run self-test</button><button class="small" data-a="rbdiagcopy">Copy diagnostics</button></div></div>
    <div class="small muted" style="margin:6px 0 8px">Signed in as ${esc(d.env.user || 'unknown')}${d.env.isAdmin ? ' (admin)' : ''}. The API version is ${esc(d.env.apiVersion)}.${d.env.demo ? ' The app is running in demo mode with sample data.' : ''}</div>
    ${d.pending.length ? `<div class="banner warn">Waiting on monday: ${esc(d.pending.map(p => `${p.what} (${Math.round(p.waitedMs / 1000)} s)`).join('; '))}</div>` : ''}
    <table><tbody>${stepRows(d.boot)}</tbody></table>${testRows()}
    <details style="margin-top:10px"><summary>Recent calls (${d.trace.length})</summary><table style="margin-top:8px"><tbody>${d.trace.slice(0, 25).map(t => `<tr><td>${t.ok ? '<span class="pill green">ok</span>' : '<span class="pill red">failed</span>'}</td><td>${esc(t.what)}</td><td class="muted small">${t.ms} ms</td><td class="small">${esc(t.error || '')}</td></tr>`).join('')}</tbody></table></details></div>`;
}

function storageBanner() {
  const f = S.state && S.state.storageFallback;
  if (!f) return '';
  return `<div class="banner warn"><b>monday storage is not responding, so results are kept in this window only.</b> A refresh still works, but the results disappear when you close or reload the view. Reload the view to try storage again.<details><summary>Technical detail</summary><pre>${esc(f)}</pre></details></div>`;
}
