/* Data Health Check — dhc-monday-api.js
 * Pure monday API helpers: error text, response classification, queries and fetchers.
 */
'use strict';

// Pure monday API helpers shared by the server (src/monday.js) and the standalone single file build:
// error text, response classification, queries and fetchers. No network code lives here.

class MondayError extends Error {
  constructor(message, opts = {}) {
    super(message);
    this.name = 'MondayError';
    this.fatal = !!opts.fatal;
    this.status = opts.status || 0;
    this.requestId = opts.requestId || null;
  }
}

function asId(v) {
  const s = String(v).trim();
  if (!/^\d+$/.test(s)) throw new Error(`"${v}" is not a valid monday ID (digits only).`);
  return s;
}

function parseIdOrUrl(input) {
  const s = String(input || '').trim();
  const m = s.match(/boards\/(\d+)/) || s.match(/^(\d+)$/);
  return m ? m[1] : null;
}

function hint(status, text) {
  const h = [];
  if (status === 401 || /Unauthorized|InvalidToken|not authenticated/i.test(text)) h.push('The API token was rejected. Save a new personal API token on the Sources tab (avatar > Developers > My access tokens).');
  if (status === 403 || /permission|not allowed|Forbidden|ACCESS_DENIED/i.test(text)) h.push('The token user cannot access this resource. Private and shareable boards are only returned when the token user is a member. Use an admin who is a member of every board.');
  if (/Cannot query field|doesn't exist on type|Unknown type|Unknown argument|Fragment cannot be spread|used in position expecting/i.test(text)) h.push('The API version in use does not support a field in the query. The app retries with simpler queries. If that also fails, set the API version: MONDAY_API_VERSION on the server or API_VERSION at the top of the standalone index.html.');
  if (/DAILY_LIMIT_EXCEEDED/.test(text)) h.push('The account has used its daily API call limit. Run a refresh after midnight UTC, when the limit resets.');
  if (/COMPLEXITY|budget exhausted|RATE_LIMIT|FIELD_LIMIT|status : 429|Concurrency limit/i.test(text)) h.push('The rate or complexity limit was reached. The app waits and retries automatically. If this keeps happening, run the refresh outside working hours.');
  if (status >= 500 || /timeout|timed out/i.test(text)) h.push('monday returned a server error or timed out. Boards with many mirror or formula columns are the usual cause.');
  if (/InvalidBoardIdException|ResourceNotFound|not found/i.test(text)) h.push('The board could not be found. It may have been deleted or moved during the run.');
  if (/Cursor.*expired|CursorExpired/i.test(text)) h.push('The items cursor expired. The board will be retried on the next refresh.');
  if (!h.length) h.push('No known pattern matched. Check the GraphQL errors above.');
  return h.join(' ');
}

function describe({ context, status, json, raw, requestId, query }) {
  const L = [`monday API call failed: ${context}`, `  HTTP status: ${status}`];
  if (requestId) L.push(`  Request id: ${requestId}`);
  if (json && Array.isArray(json.errors)) {
    L.push('  GraphQL errors:');
    for (const e of json.errors) {
      if (!e) continue;
      const path = Array.isArray(e.path) ? e.path.join('.') : '-';
      const ext = e.extensions ? JSON.stringify(e.extensions).slice(0, 400) : '-';
      L.push(`    - ${e.message}`, `      path=${path} extensions=${ext}`);
    }
  }
  if (json && (json.error_code || json.error_message)) L.push(`  error_code: ${json.error_code}`, `  error_message: ${json.error_message}`);
  if (!json && raw) L.push(`  Response body (not JSON): ${String(raw).trim().slice(0, 600)}`);
  const text = L.join('\n'); // the hint looks at the error only, never at the query text
  L.push(`  Query: ${String(query).replace(/\s+/g, ' ').trim().slice(0, 300)}`);
  L.push(`  Suggested fix: ${hint(status, text)}`);
  return L.join('\n');
}


function retryInSeconds(json) {
  let s = 0;
  if (json) {
    for (const e of json.errors || []) if (e && e.extensions && e.extensions.retry_in_seconds) s = Number(e.extensions.retry_in_seconds);
    const m = String(json.error_message || '').match(/reset in (\d+) second/i);
    if (!s && m) s = Number(m[1]);
  }
  return s;
}

// Decide what a response means. kind: ok | fatal | retry | badjson | error
function classify({ context, status, json, raw, requestId, query }) {
  const codes = [];
  const msgs = [];
  if (json) {
    for (const e of json.errors || []) if (e) { codes.push(e.extensions && e.extensions.code); msgs.push(e.message); }
    codes.push(json.error_code); msgs.push(json.error_message);
  }
  const codeList = codes.filter(Boolean).map(String);
  const msgText = msgs.filter(Boolean).join(' | ');
  const text = () => describe({ context, status, json, raw, requestId, query });
  const fatal = status === 401 || status === 403 || codeList.includes('DAILY_LIMIT_EXCEEDED') || codeList.some(c => /Unauthorized|InvalidToken|UserUnauthorized/i.test(c));
  if (fatal) return { kind: 'fatal', text: text(), codes: codeList };
  const retryable = status === 429 || status >= 500 || codeList.some(c => /COMPLEXITY|RATE_LIMIT|CONCURRENCY|maxConcurrency|INTERNAL_SERVER|FIELD_LIMIT/i.test(c)) || /budget exhausted|rate limit|try again later|Concurrency limit/i.test(msgText);
  if (retryable) return { kind: 'retry', text: text(), codes: codeList, retryIn: retryInSeconds(json) };
  if (json === null) return { kind: 'badjson', text: text(), codes: codeList };
  if (codeList.length || (json.errors && json.errors.length) || json.error_message || status !== 200) return { kind: 'error', text: text(), codes: codeList };
  return { kind: 'ok', codes: codeList };
}

const fill = (qs, tokens) => qs.map(q => Object.entries(tokens).reduce((s, [k, v]) => s.split(`__${k}__`).join(String(v)), q));

// ---- Queries ----------------------------------------------------------------------------------

const ME = [
  'query { me { id name email account { id name slug tier } } }',
  'query { me { id name email account { id name slug } } }'
];
const WORKSPACE = [
  'query { workspaces(ids: [__WS__]) { id name kind description state created_at } }',
  'query { workspaces(ids: [__WS__]) { id name kind } }'
];
const FOLDERS = [
  'query { folders(workspace_ids: [__WS__], limit: 100, page: __PAGE__) { id name parent { id name } } }',
  'query { folders(workspace_ids: [__WS__], limit: 100, page: __PAGE__) { id name } }'
];
const USERS = ['query { users(limit: 200, page: __PAGE__) { id name email title } }', 'query { users(limit: 200, page: __PAGE__) { id name email } }'];
const USERS_INACTIVE = ['query { users(limit: 200, page: __PAGE__, non_active: true) { id name email title } }', 'query { users(limit: 200, page: __PAGE__, non_active: true) { id name email } }'];

const BOARD_FIELDS = [
  'id name type board_kind state description items_count updated_at workspace_id board_folder_id owners { id name email } groups { id title archived deleted } columns { id title type archived settings_str }',
  'id name type state items_count workspace_id board_folder_id owners { id name } groups { id title archived deleted } columns { id title type archived }',
  'id name type state items_count groups { id title } columns { id title type }'
];
const BOARDS_IN_WS = 'query { boards(workspace_ids: [__WS__], state: __STATE__, limit: 25, page: __PAGE__) { __FIELDS__ } }';
const BOARDS_BY_ID = 'query { boards(ids: [__IDS__], state: all, limit: 25) { __FIELDS__ } }';

const FRAGMENTS = [
`fragment ItemFields on Item {
  id name state created_at updated_at creator_id
  group { id title }
  parent_item { id }
  column_values {
    id type text value
    ... on MirrorValue { display_value }
    ... on BoardRelationValue { display_value linked_item_ids }
    ... on FormulaValue { display_value }
    ... on DependencyValue { display_value linked_item_ids }
    ... on PeopleValue { persons_and_teams { id kind } }
  }
}`,
`fragment ItemFields on Item {
  id name state created_at updated_at creator_id
  group { id title }
  column_values {
    id type text value
    ... on BoardRelationValue { linked_item_ids }
    ... on PeopleValue { persons_and_teams { id kind } }
  }
}`,
`fragment ItemFields on Item {
  id name state created_at updated_at
  group { id title }
  column_values { id type text value }
}`
];
const ITEMS_FIRST = 'query { complexity { before after query reset_in_x_seconds } boards(ids: [__BOARD__], state: all) { items_page(limit: __LIMIT__) { cursor items { ...ItemFields } } } }';
const ITEMS_NEXT = 'query ($cursor: String!) { complexity { before after query reset_in_x_seconds } next_items_page(cursor: $cursor, limit: __LIMIT__) { cursor items { ...ItemFields } } }';

// ---- Fetchers ---------------------------------------------------------------------------------

async function fetchMe(c) {
  return (await c.variants(ME, 'Token check (me)')).data.me;
}

async function fetchWorkspace(c, id) {
  const r = await c.variants(fill(WORKSPACE, { WS: asId(id) }), `Workspace ${id}`);
  return (r.data.workspaces || []).filter(Boolean)[0] || null;
}

async function fetchFolders(c, wsId) {
  const out = [];
  let v = 0;
  for (let page = 1; page <= 20; page++) {
    const r = await c.variants(fill(FOLDERS, { WS: asId(wsId), PAGE: page }), `Folders page ${page}`, v);
    v = r.variant;
    const batch = (r.data.folders || []).filter(Boolean);
    out.push(...batch);
    if (batch.length < 100) break;
  }
  return out;
}

async function fetchUsers(c) {
  const map = new Map();
  for (const [label, qs, active] of [['Users', USERS, true], ['Deactivated users', USERS_INACTIVE, false]]) {
    let v = 0;
    for (let page = 1; page <= 100; page++) {
      const r = await c.variants(fill(qs, { PAGE: page }), `${label} page ${page}`, v);
      v = r.variant;
      const batch = (r.data.users || []).filter(Boolean);
      for (const u of batch) {
        const key = String(u.id);
        if (map.has(key)) { if (!active) map.get(key).enabled = false; continue; }
        map.set(key, { id: key, name: u.name, email: u.email || null, enabled: active });
      }
      if (batch.length < 200) break;
    }
  }
  return map;
}

async function fetchBoardsInWorkspace(c, wsId, includeArchived = false) {
  const qs = BOARD_FIELDS.map(f => BOARDS_IN_WS.replace('__FIELDS__', f));
  const state = includeArchived ? 'all' : 'active';
  const out = [];
  let v = 0;
  for (let page = 1; page <= 100; page++) {
    const r = await c.variants(fill(qs, { WS: asId(wsId), STATE: state, PAGE: page }), `Boards page ${page} (workspace ${wsId})`, v);
    v = r.variant;
    const batch = (r.data.boards || []).filter(Boolean);
    out.push(...batch);
    if (batch.length < 25) break;
  }
  return out;
}

async function fetchBoardsByIds(c, ids) {
  const out = [];
  const qs = BOARD_FIELDS.map(f => BOARDS_BY_ID.replace('__FIELDS__', f));
  for (let i = 0; i < ids.length; i += 25) {
    const slice = ids.slice(i, i + 25).map(asId).join(', ');
    const r = await c.variants(fill(qs, { IDS: slice }), `Boards by id (${slice})`);
    out.push(...(r.data.boards || []).filter(Boolean));
  }
  return out;
}

async function fetchBoardItems(c, board, pageSize, log, includeInactive = false) {
  const ctx = `Items for board ${board.id} '${board.name}'`;
  const firstQs = FRAGMENTS.map(f => fill([ITEMS_FIRST], { BOARD: asId(board.id), LIMIT: pageSize })[0] + '\n' + f);
  const first = await c.variants(firstQs, `${ctx}, page 1`);
  const data = (first.data.boards || []).filter(Boolean)[0];
  if (!data) {
    throw new MondayError(`Board ${board.id} was not returned by the items query (type '${board.type}', state '${board.state}', items_count ${board.items_count}). The most common cause is that the token user is not a member of a private or shareable board. The other cause is a board type that does not support items_page.`);
  }
  const items = [...(data.items_page.items || []).filter(Boolean)];
  log('debug', `${ctx}: page 1 returned ${items.length} items using query variant ${first.variant + 1} of ${firstQs.length}.`);
  let cursor = data.items_page.cursor;
  let page = 1;
  let partial = false;
  let variant = first.variant;
  while (cursor) {
    page++;
    const nextQs = FRAGMENTS.map(f => fill([ITEMS_NEXT], { LIMIT: pageSize })[0] + '\n' + f);
    try {
      const r = await c.variants(nextQs, `${ctx}, page ${page}`, variant, { cursor });
      variant = Math.max(variant, r.variant);
      const got = (r.data.next_items_page.items || []).filter(Boolean);
      items.push(...got);
      log('debug', `${ctx}: page ${page} returned ${got.length} items (${items.length} so far).`);
      cursor = r.data.next_items_page.cursor;
    } catch (e) {
      if (e.fatal) throw e;
      partial = true;
      log('error', `${ctx}: page ${page} failed, the board is audited on the first ${items.length} items only.`, e.message);
      break;
    }
  }
  if (includeInactive) return { items, pages: page, partial, variant };
  const live = items.filter(i => !i.state || i.state === 'active');
  if (live.length < items.length) log('info', `${ctx}: ${items.length - live.length} archived or deleted items were left out.`);
  return { items: live, pages: page, partial, variant };
}
