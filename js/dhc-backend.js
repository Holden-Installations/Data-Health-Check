/* Data Health Check — dhc-backend.js
 * Standalone backend: runs in the browser inside the monday board view. Storage, the API client,
 * saved settings, the scan runner and the routes the screen calls. Exposes window.B.
 */
'use strict';

// ===== Standalone backend: runs entirely in the browser inside the monday board view =====
// The scan uses the monday SDK (the signed in user's permissions), results are cached in monday instance
// storage so every user of the view sees the same snapshot.

// API_VERSION, ADMIN_USER_IDS and STALE_DAYS are in dhc-config.js
const RUN_ID = Math.random().toString(36).slice(2);
const SCHEMA = 1;

const monday = window.mondaySdk ? window.mondaySdk() : null;
if (monday && API_VERSION) monday.setApiVersion(API_VERSION); // also covers calls made outside query()
// Error monitoring lives in js/monitoring.js (loaded first in the page head).
// If that file ever fails to load, these do-nothing stand-ins keep the app working.
const AM = window.AppMonitoring || {
  attach() {}, wrapApiCall(p) { return p; }, reportApiFailure(e) { return e; }, reportLoadFailure() {}, report() {}
};
if (monday) AM.attach(monday);
// Schema errors are expected while variants() tries simpler queries, so they are not reported as API errors.
const SCHEMA_PROBLEM = /Cannot query field|doesn't exist on type|Unknown type|Unknown argument|Fragment cannot be spread|used in position expecting|is not defined by type/i;
const urlParams = new URLSearchParams(location.search);
let demo = urlParams.get('demo') === '1';
let ctx = { userId: null, userName: null, isAdmin: false };
const withTimeout = (p, ms) => Promise.race([p, new Promise(res => setTimeout(() => res(null), ms))]);

// ---- storage ---------------------------------------------------------------------------------
const mem = new Map();
let gateChain = Promise.resolve();
function gated(fn) {
  const run = gateChain.then(fn, fn);
  const gap = () => new Promise(r => setTimeout(r, demo ? 0 : 110));
  gateChain = run.then(gap, gap);
  return run;
}
async function kvGet(k) {
  if (demo) return mem.has(k) ? JSON.parse(mem.get(k)) : null;
  return gated(async () => {
    const r = await monday.storage.instance.getItem(k);
    const v = r && r.data && r.data.value;
    if (v == null || v === '') return null;
    if (typeof v === 'object') return v;
    try { return JSON.parse(v); } catch (e) { return null; }
  });
}
async function kvSet(k, o) {
  if (demo) { mem.set(k, JSON.stringify(o)); return; }
  await gated(async () => {
    const r = await monday.storage.instance.setItem(k, JSON.stringify(o));
    if (r && r.data && r.data.success === false) throw new Error(`monday storage rejected the write for ${k}: ${r.data.error || 'unknown error'}`);
  });
}
async function kvDel(k) {
  if (demo) { mem.delete(k); return; }
  await gated(async () => { try { await monday.storage.instance.deleteItem(k); } catch (e) { /* already gone */ } });
}
const CHUNK = 700000;
async function putBlob(prefix, value) {
  const s = JSON.stringify(value);
  const n = Math.max(1, Math.ceil(s.length / CHUNK));
  for (let i = 0; i < n; i++) await kvSet(`${prefix}:${i}`, { s: s.slice(i * CHUNK, (i + 1) * CHUNK) });
  await kvSet(`${prefix}:meta`, { n, chars: s.length, at: new Date().toISOString() });
}
async function getBlob(prefix) {
  const meta = await kvGet(`${prefix}:meta`);
  if (!meta) return null;
  let s = '';
  for (let i = 0; i < meta.n; i++) {
    const c = await kvGet(`${prefix}:${i}`);
    if (!c) throw new Error(`Stored data for ${prefix} is incomplete (chunk ${i} of ${meta.n} is missing). Run a full refresh.`);
    s += c.s;
  }
  return JSON.parse(s);
}
async function delBlob(prefix) {
  const meta = await kvGet(`${prefix}:meta`);
  if (!meta) return;
  for (let i = 0; i < meta.n; i++) await kvDel(`${prefix}:${i}`);
  await kvDel(`${prefix}:meta`);
}

// ---- monday API through the SDK ---------------------------------------------------------------
function makeClient(log, maxRetries = SCAN.maxRetries) {
  let calls = 0;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  async function queryWithRetries(q, variables = {}, context = 'query') {
    let last = 'No response received.';
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      calls++;
      const t0 = Date.now();
      let json = null;
      try {
        const opts = {};
        if (variables && Object.keys(variables).length) opts.variables = variables;
        if (API_VERSION) opts.apiVersion = API_VERSION;
        json = await monday.api(q, opts);
      } catch (e) {
        const msg = (e && (e.message || e.error_message)) || String(e);
        if (e && typeof e === 'object' && (e.errors || e.error_code)) json = e;
        else if (/network|failed to fetch|timeout|timed out|load failed/i.test(msg)) {
          last = `Transport error: ${msg}`;
          const wait = Math.min(60, 2 ** attempt);
          log('warn', `[${context}] ${last} (attempt ${attempt}/${maxRetries}); retrying in ${wait}s.`);
          await sleep(wait * 1000);
          continue;
        } else json = { errors: [{ message: msg, extensions: {} }] };
      }
      const requestId = (json && (json.account_id ? `account ${json.account_id}` : null)) || null;
      const c = classify({ context, status: 200, json, raw: '', requestId, query: q });
      if (c.kind === 'fatal') throw new MondayError(c.text, { fatal: true });
      if (c.kind === 'retry') {
        const wait = (c.retryIn || Math.min(60, 2 ** attempt)) + 1;
        last = c.text;
        log('warn', `[${context}] Throttled or server error (codes ${c.codes.join(',') || '-'}) on attempt ${attempt}/${maxRetries}; waiting ${wait}s.`, c.text);
        await sleep(wait * 1000);
        continue;
      }
      if (c.kind === 'badjson') {
        last = c.text;
        if (attempt < maxRetries) { log('warn', `[${context}] Empty or invalid response; retrying.`, c.text); await sleep(Math.min(30, 2 ** attempt) * 1000); continue; }
        throw new MondayError(last);
      }
      if (c.kind === 'error') throw new MondayError(c.text);
      const cx = json.data && json.data.complexity;
      log('debug', `[${context}] OK in ${Date.now() - t0} ms (attempt ${attempt})${cx ? `, complexity cost ${cx.query}, budget left ${cx.after}, resets in ${cx.reset_in_x_seconds}s` : ''}`);
      if (cx && cx.after < 1000000 && cx.reset_in_x_seconds > 0) {
        log('warn', `Complexity budget low (${cx.after} left). Pausing ${cx.reset_in_x_seconds}s for it to reset.`);
        await sleep((Number(cx.reset_in_x_seconds) + 1) * 1000);
      }
      return json.data;
    }
    throw new MondayError(`Gave up after ${maxRetries} attempts on ${context}.\n${last}`);
  }
  // Reports a failed call once, after its retries are used up (see js/monitoring.js).
  async function query(q, variables = {}, context = 'query') {
    try { return await queryWithRetries(q, variables, context); }
    catch (e) { if (!demo && !SCHEMA_PROBLEM.test((e && e.message) || '')) AM.reportApiFailure(e); throw e; }
  }
  async function variants(queries, context, startAt = 0, variables = {}) {
    for (let i = startAt; i < queries.length; i++) {
      try { return { data: await query(queries[i], variables, context), variant: i }; }
      catch (e) {
        const schemaProblem = SCHEMA_PROBLEM.test(e.message);
        if (e.fatal || !schemaProblem || i === queries.length - 1) throw e;
        log('warn', `[${context}] Query variant ${i + 1} of ${queries.length} failed, trying a simpler one.`, e.message);
      }
    }
  }
  return { query, variants, calls: () => calls };
}

// ---- configuration ----------------------------------------------------------------------------
const KEYS = { sources: 'cfg:sources', rules: 'cfg:rules', ui: 'cfg:ui', state: 'scan:state', ptr: 'snapshot:ptr' };
async function getSources() { return { ...DEFAULT_SOURCES, ...((await kvGet(KEYS.sources)) || {}) }; }
async function setSources(s) {
  const ids = a => [...new Set((a || []).map(String).filter(x => /^\d+$/.test(x)))];
  const v = { workspaceIds: ids(s.workspaceIds), includeBoardIds: ids(s.includeBoardIds), excludeBoardIds: ids(s.excludeBoardIds) };
  await kvSet(KEYS.sources, v);
  return v;
}
async function getRules() {
  const r = { ...DEFAULT_RULES, ...((await kvGet(KEYS.rules)) || {}) };
  for (const k of ['requiredColumns', 'ignoreColumns', 'keyColumns', 'ownerColumns']) r[k] = r[k] || {};
  r.logBoardIds = (r.logBoardIds || []).map(String);
  return r;
}
async function setRules(patch) {
  const cur = await getRules();
  const num = (v, d, min, max) => { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d; };
  const next = { ...cur };
  if (patch.suggestThreshold !== undefined) next.suggestThreshold = num(patch.suggestThreshold, cur.suggestThreshold, 0.5, 1);
  if (patch.suggestMinItems !== undefined) next.suggestMinItems = Math.round(num(patch.suggestMinItems, cur.suggestMinItems, 2, 1000));
  if (patch.outlierMinN !== undefined) next.outlierMinN = Math.round(num(patch.outlierMinN, cur.outlierMinN, 5, 1000));
  if (patch.iqrMultiplier !== undefined) next.iqrMultiplier = num(patch.iqrMultiplier, cur.iqrMultiplier, 1, 10);
  if (patch.verbose !== undefined) next.verbose = !!patch.verbose;
  if (patch.staleDays !== undefined) next.staleDays = Math.round(num(patch.staleDays, cur.staleDays, 7, 3650));
  if (Array.isArray(patch.logBoardIds)) next.logBoardIds = [...new Set(patch.logBoardIds.map(String).filter(x => /^\d+$/.test(x)))];
  await kvSet(KEYS.rules, next);
  return next;
}
async function setOverride({ boardId, columnId, action, on }) {
  if (!/^\d+$/.test(String(boardId)) || !/^[\w\-.]+$/.test(String(columnId))) throw new Error('Invalid board or column id.');
  const r = await getRules();
  const map = { required: 'requiredColumns', ignore: 'ignoreColumns', key: 'keyColumns' }[action];
  if (action === 'owner') { if (on) r.ownerColumns[boardId] = columnId; else delete r.ownerColumns[boardId]; }
  else if (map) {
    const set = new Set(r[map][boardId] || []);
    if (on) set.add(columnId); else set.delete(columnId);
    if (set.size) r[map][boardId] = [...set]; else delete r[map][boardId];
  } else throw new Error(`Unknown override action "${action}".`);
  await kvSet(KEYS.rules, r);
  return r;
}

// ---- scan ------------------------------------------------------------------------------------
let scanState = null;
let running = null;
const listeners = [];
function summarise(st) {
  if (!st) return null;
  const { log, ...rest } = st;
  return { ...rest, errors: (log || []).filter(l => l.level === 'error').length, warnings: (log || []).filter(l => l.level === 'warn').length };
}
const emit = () => { const s = summarise(scanState); listeners.forEach(fn => { try { fn(s); } catch (e) { /* ignore */ } }); };
function makeLogger(state) {
  return (level, message, detail) => {
    if (level === 'debug' && !state.verbose) return;
    const e = { t: new Date().toISOString(), level, msg: String(message).slice(0, 400) };
    if (detail) e.detail = String(detail).slice(0, SCAN.logDetailCap);
    state.log.push(e);
    const cap = state.verbose ? SCAN.logCapVerbose : SCAN.logCap;
    if (state.log.length > cap) state.log.splice(40, state.log.length - cap);
    emit();
  };
}

async function startScan(trigger = 'manual') {
  if (demo) return { started: false, reason: 'Demo mode does not call monday.' };
  if (!ctx.isAdmin) return { started: false, reason: 'Only an account admin can run a refresh, so a partial view of the workspace cannot replace the shared cache.' };
  if (running) return { started: false, reason: 'A scan is already running in this window.', state: summarise(scanState) };
  const cur = await kvGet(KEYS.state);
  if (cur && cur.status === 'running' && cur.runId !== RUN_ID && Date.now() - cur.heartbeat < 90000) {
    return { started: false, reason: `A scan started by ${cur.by || 'another user'} is already running. Wait for it to finish.`, state: summarise(cur) };
  }
  const st = { id: Date.now().toString(36), runId: RUN_ID, status: 'running', phase: 'discover', trigger, by: ctx.userName, byId: ctx.userId, startedAt: new Date().toISOString(), heartbeat: Date.now(), idx: 0, total: 0, queueLength: 0, current: null, failed: 0, partial: 0, apiCalls: 0, error: null, log: [] };
  scanState = st;
  running = { cancel: false };
  makeLogger(st)('info', `Scan ${st.id} started by ${ctx.userName} (${trigger}).`);
  runScan(st);
  return { started: true, state: summarise(st) };
}

async function runScan(st) {
  const log = makeLogger(st);
  const client = makeClient(log);
  let lastPersist = 0;
  const persist = async force => {
    if (!force && Date.now() - lastPersist < 15000) return;
    lastPersist = Date.now(); st.heartbeat = Date.now(); st.apiCalls = client.calls();
    try { await kvSet(KEYS.state, st); } catch (e) { /* keep scanning */ }
  };
  try {
    await persist(true);
    const rules = await getRules();
    st.verbose = !!rules.verbose;
    log('info', `Verbose logging is ${st.verbose ? 'on' : 'off'} and the API version is ${API_VERSION || 'the account default'}.`);
    const sources = await getSources();
    const found = await discoverBoards(client, sources, log);
    const userMap = new Map(found.users.map(u => [u.id, u]));
    st.phase = 'boards'; st.total = st.queueLength = found.boardList.length;
    const results = [];
    for (const board of found.boardList) {
      if (running.cancel) break;
      st.current = board.name;
      const { result, outcome } = await scanBoard({ board, client, userMap, rules, log, position: { idx: st.idx, total: st.total } });
      if (outcome === 'failed') st.failed++;
      if (outcome === 'partial') st.partial++;
      results.push(result);
      st.idx++;
      emit();
      await persist(false);
    }
    if (running.cancel) {
      st.status = 'cancelled'; st.finishedAt = new Date().toISOString();
      log('warn', 'Scan cancelled; the previous cache is unchanged.');
    } else {
      log('info', 'All boards are processed and the snapshot is being built.');
      st.apiCalls = client.calls();
      const snap = buildSnapshot({ results, ctx: { ...found, userMap }, rules, state: st });
      snap.scannedBy = { id: ctx.userId, name: ctx.userName };
      snap.schema = SCHEMA;
      const t = snap.totals;
      log('info', `Scan complete: ${t.boards} boards (${t.boardsFailed} failed, ${t.boardsPartial} partial), ${t.items} items, ${t.itemsFlagged} with issues.`);
      snap.log = st.log;
      const old = await kvGet(KEYS.ptr);
      const prefix = `snapshot:${st.id}`;
      await putBlob(prefix, snap);
      await kvSet(KEYS.ptr, { prefix, scanId: st.id, generatedAt: snap.generatedAt, trigger: st.trigger, totals: snap.totals });
      st.status = 'done'; st.finishedAt = new Date().toISOString(); st.current = null;
      try { if (old && old.prefix !== prefix) await delBlob(old.prefix); } catch (e) { /* old snapshot left behind */ }
    }
  } catch (e) {
    AM.reportLoadFailure(e, 'Scan stopped');
    st.status = 'failed'; st.error = e.message; st.finishedAt = new Date().toISOString();
    log('error', e.fatal ? 'Scan stopped: monday rejected the request and retrying will not help.' : `Scan stopped by an unexpected error: ${e.message}`, e.fatal ? e.message : e.stack);
  } finally {
    running = null;
    st.apiCalls = client.calls();
    await persist(true);
    emit();
  }
}

// ---- API surface used by the view -----------------------------------------------------------
const need = () => { if (!ctx.isAdmin || demo) { const e = new Error(demo ? 'Demo mode is read only.' : 'Only an account admin can do this.'); throw e; } };
let demoSnap = null;

async function currentScan() {
  if (scanState) return summarise(scanState);
  const st = await kvGet(KEYS.state);
  if (st && st.status === 'running' && Date.now() - st.heartbeat > 90000) { st.status = 'interrupted'; st.error = 'The browser window that started this scan was closed before it finished. The previous cache is unchanged.'; }
  return summarise(st);
}

async function route(path, opts = {}) {
  const method = opts.method || 'GET';
  const body = opts.body || {};
  const [p, qs] = path.split('?');
  if (p === '/state') {
    const [sources, rules, ptr, ui, scan] = await Promise.all([getSources(), getRules(), demo ? null : kvGet(KEYS.ptr), kvGet(KEYS.ui), currentScan()]);
    return { demo, isAdmin: ctx.isAdmin, tokenSaved: true, user: ctx.userName, scan, snapshot: demo ? { generatedAt: demoSnap.generatedAt, totals: demoSnap.totals } : ptr, sources: demo ? demoSnap.sources : sources, rules: demo ? { ...rules, ...demoSnap.rules } : rules, autoRefresh: !!(ui && ui.autoRefresh), staleDays: STALE_DAYS };
  }
  if (p === '/snapshot') {
    if (demo) return demoSnap;
    const ptr = await kvGet(KEYS.ptr);
    const snap = ptr ? await getBlob(ptr.prefix) : null;
    if (!snap) { const e = new Error('No snapshot yet. An admin needs to run the first refresh.'); e.status = 404; throw e; }
    return snap;
  }
  if (p === '/log') {
    const st = scanState || (await kvGet(KEYS.state));
    return { scan: await currentScan(), log: st ? st.log || [] : [] };
  }
  if (p === '/refresh' && method === 'POST') { need(); return startScan('manual'); }
  if (p === '/refresh/cancel') { need(); if (running) { running.cancel = true; return { cancelled: true }; } return { cancelled: false }; }
  if (p === '/sources') { need(); return setSources(body); }
  if (p === '/rules') { need(); return setRules(body); }
  if (p === '/rules/override') { need(); return setOverride(body); }
  if (p === '/auto') { need(); await kvSet(KEYS.ui, { autoRefresh: !!body.on }); return { autoRefresh: !!body.on }; }
  if (p === '/boards/lookup') {
    need();
    const id = parseIdOrUrl(decodeURIComponent((qs || '').replace(/^q=/, '')));
    if (!id) { const e = new Error('Enter a board ID or a board URL.'); throw e; }
    try {
      const [b] = await fetchBoardsByIds(makeClient(() => {}, 2), [id]);
      if (!b) throw new Error(`Board ${id} was not found, or you cannot see it.`);
      return { id: String(b.id), name: b.name, type: b.type, workspaceId: b.workspace_id ? String(b.workspace_id) : null, items: b.items_count };
    } catch (e) { const err = new Error(e.message.split('\n')[0]); err.detail = e.message; err.reported = e.reported; throw err; }
  }
  if (p === '/workspaces/lookup') {
    need();
    const id = String(body.id || '').trim();
    if (!/^\d+$/.test(id)) throw new Error('A workspace ID is digits only.');
    try {
      const ws = await fetchWorkspace(makeClient(() => {}, 2), id);
      if (!ws) throw new Error(`Workspace ${id} was not found, or you are not a member.`);
      return { id: String(ws.id), name: ws.name, kind: ws.kind };
    } catch (e) { const err = new Error(e.message.split('\n')[0]); err.detail = e.message; err.reported = e.reported; throw err; }
  }
  const e = new Error(`Unknown route ${path}`); e.status = 404; throw e;
}

async function init() {
  if (!monday) demo = true;
  if (!demo) {
    const c = await withTimeout(monday.get('context'), 3000);
    if (!c || !c.data) demo = true;
    else {
      const u = c.data.user || {};
      ctx.userId = String(u.id || '');
      ctx.isAdmin = (u.isAdmin === true || ADMIN_USER_IDS.includes(ctx.userId)) && !u.isGuest && !u.isViewOnly;
      const me = await withTimeout(monday.api('query { me { name } }'), 4000);
      ctx.userName = (me && me.data && me.data.me && me.data.me.name) || `user ${ctx.userId}`;
    }
  }
  if (demo) {
    demoSnap = JSON.parse(JSON.stringify(window.DQ_DEMO));   // a fresh copy, as parsing the JSON block gave
    ctx = { userId: 'demo', userName: 'Demo user', isAdmin: true };
  }
}

window.B = {
  init, route,
  onProgress: fn => listeners.push(fn),
  openItem: (boardId, itemId) => { if (monday && !demo) monday.execute('openItemCard', { itemId: Number(itemId) }); else window.open(`https://${(demoSnap && demoSnap.account.slug) || 'app'}.monday.com/boards/${boardId}/pulses/${itemId}`, '_blank'); },
  isDemo: () => demo
};
