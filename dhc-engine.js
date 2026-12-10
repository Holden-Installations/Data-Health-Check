/* Data Health Check — dhc-engine.js
 * Data quality engine: column profiles and per-item flags for one board. No network or storage code.
 */
'use strict';

// Data quality engine. Takes one board and its raw items and returns column profiles plus per item flags.
// Flag types: Null, Duplicate, Outlier, Format, DateRange, Timeline, Label, InactiveOwner.
// Flag severity: 'rule' (admin configured), 'auto' (detected), 'suggested' (auto detected required column,
// shown only when the admin asks for suggested null checks).



const DAY = 86400000;

const CLASS_MAP = {
  name: 'text', text: 'text', email: 'text', phone: 'text', link: 'text', location: 'text', week: 'text', hour: 'text',
  long_text: 'longtext',
  status: 'category', color: 'category', dropdown: 'category', tags: 'category', country: 'category', world_clock: 'category',
  numbers: 'number', numeric: 'number', rating: 'number', progress: 'number', vote: 'number',
  date: 'date', timeline: 'timeline',
  checkbox: 'checkbox', boolean: 'checkbox',
  people: 'people', 'multiple-person': 'people', person: 'people', team: 'people',
  board_relation: 'relation', dependency: 'relation',
  mirror: 'derived', lookup: 'derived', formula: 'derived',
  file: 'file', doc: 'file', direct_doc: 'file',
  auto_number: 'system', creation_log: 'system', last_updated: 'system', item_id: 'system', button: 'system',
  subtasks: 'system', subitems: 'system', time_tracking: 'system', integration: 'system'
};
const classOf = t => CLASS_MAP[t] || 'other';

// ---- parsing helpers --------------------------------------------------------------------------

const clean = x => (x == null ? null : String(x).trim());
function parseJson(raw) {
  if (raw == null) return null;
  if (typeof raw !== 'string') return raw;
  if (!raw.trim()) return null;
  try { return JSON.parse(raw); } catch { return null; }
}
function toMs(s) {
  if (s == null) return null;
  if (typeof s === 'number') return s;
  const t = String(s).trim();
  if (!t) return null;
  const ms = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(t) ? `${t}T00:00:00Z` : t);
  return Number.isNaN(ms) ? null : ms;
}
const ymd = ms => (ms == null ? null : new Date(ms).toISOString().slice(0, 10));
function toNum(s) {
  if (s == null) return null;
  if (typeof s === 'number') return Number.isFinite(s) ? s : null;
  const c = String(s).replace(/[^\d.\-eE]/g, '');
  if (!c) return null;
  const n = Number(c);
  return Number.isFinite(n) ? n : null;
}
const normKey = s => (s == null ? '' : String(s).toLowerCase().replace(/[^\p{L}\p{Nd}]/gu, ''));
const limit = (s, n = 60) => { const t = String(s == null ? '' : s).replace(/\s+/g, ' '); return t.length > n ? `${t.slice(0, n)}...` : t; };
const fmtNum = v => (v == null ? '' : String(Math.round(v * 100) / 100));

// "2026-001 | EEMS03" becomes "9-9 | A9": a character class signature used to spot values that look different.
function shapeOf(s) {
  if (s == null || !String(s).trim()) return '';
  let t = String(s).trim();
  t = t.replace(/\p{Lu}/gu, 'A').replace(/[\p{Ll}\p{Lt}\p{Lm}\p{Lo}]/gu, 'a').replace(/\p{Nd}/gu, '9').replace(/\s+/g, ' ').replace(/(.)\1+/g, '$1');
  return t.length > 40 ? `${t.slice(0, 40)}~` : t;
}

function quantile(sorted, q) {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  return lo === hi ? sorted[lo] : sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}
function numStats(values, k) {
  const s = [...values].sort((a, b) => a - b);
  const n = s.length;
  const q1 = quantile(s, 0.25), q3 = quantile(s, 0.75), iqr = q3 - q1;
  return { n, min: s[0], max: s[n - 1], median: quantile(s, 0.5), q1, q3, iqr, low: q1 - k * iqr, high: q3 + k * iqr };
}

function groupBy(arr, keyFn) {
  const m = new Map();
  for (const x of arr) { const k = keyFn(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); }
  return m;
}

// ---- cells and records ------------------------------------------------------------------------

function makeCell(cv, cls) {
  let text = clean(cv.text);
  if (!text && cv.display_value) text = clean(cv.display_value);
  const val = parseJson(cv.value);
  const c = { text: text || null, empty: !text, num: null, ms: null, from: null, to: null, dur: null, persons: [], teams: [], links: 0 };
  switch (cls) {
    case 'number':
    case 'derived':
      c.num = toNum(text);
      break;
    case 'date':
      c.ms = toMs(val && val.date ? val.date : text);
      if (c.ms != null) c.empty = false;
      break;
    case 'timeline':
      if (val) {
        c.from = toMs(val.from); c.to = toMs(val.to);
        if (c.from != null && c.to != null) c.dur = (c.to - c.from) / DAY;
        if (c.from != null || c.to != null) c.empty = false;
      }
      break;
    case 'people': {
      let pt = [];
      if (Array.isArray(cv.persons_and_teams)) pt = cv.persons_and_teams;
      else if (val && Array.isArray(val.personsAndTeams)) pt = val.personsAndTeams;
      c.persons = pt.filter(x => x && x.kind === 'person').map(x => String(x.id));
      c.teams = pt.filter(x => x && x.kind === 'team').map(x => String(x.id));
      if (c.persons.length || c.teams.length) c.empty = false;
      break;
    }
    case 'relation': {
      let ids = [];
      if (Array.isArray(cv.linked_item_ids)) ids = cv.linked_item_ids;
      else if (val && Array.isArray(val.linkedPulseIds)) ids = val.linkedPulseIds;
      c.links = ids.length;
      if (ids.length) c.empty = false;
      break;
    }
    case 'checkbox':
      c.empty = !(val && (val.checked === true || val.checked === 'true'));
      break;
    default:
  }
  return c;
}

function toRecord(it, colClass) {
  const cells = new Map();
  cells.set('name', { text: clean(it.name), empty: !clean(it.name), num: null, ms: null, persons: [], teams: [], links: 0 });
  for (const cv of it.column_values || []) {
    if (!cv) continue;
    cells.set(String(cv.id), makeCell(cv, colClass.get(String(cv.id)) || classOf(cv.type)));
  }
  return {
    id: String(it.id), name: clean(it.name) || '', group: it.group ? it.group.title : null,
    parent: it.parent_item ? String(it.parent_item.id) : null,
    creator: it.creator_id ? String(it.creator_id) : null,
    updatedMs: toMs(it.updated_at), cells, owners: [], flags: []
  };
}

const flag = (rec, t, c, d, s = 'auto') => rec.flags.push({ t, c, d: limit(d, 160), s });

function pickOwnerColumn(columns, override) {
  const people = columns.filter(c => classOf(c.type) === 'people');
  if (override) { const f = people.find(c => String(c.id) === String(override)); if (f) return f; }
  if (!people.length) return null;
  return people.find(c => /owner|assignee|assigned|responsible|lead|\bpm\b|manager|person/i.test(c.title)) || people[0];
}

function r_flagged(pairs, st, rules) {
  if (pairs.length < rules.outlierMinN || !(st.iqr > 0)) return [];
  return pairs.filter(x => x.v < st.low || x.v > st.high).map(x => x.r);
}

// ---- column measurement -----------------------------------------------------------------------

function measureColumn(board, col, recs, ctx, isLog) {
  const { rules, userMap, nowMs } = ctx;
  const bid = String(board.id), id = String(col.id), title = col.title, cls = classOf(col.type);
  const n = recs.length;
  const filled = [], empty = [];
  for (const r of recs) { const c = r.cells.get(id); (c && !c.empty ? filled : empty).push(r); }
  const fillRate = n ? filled.length / n : null;
  const p = {
    id, title, type: col.type, cls, items: n, filled: filled.length, fillRate: fillRate == null ? null : Math.round(fillRate * 1e4) / 1e4,
    distinct: null, top: null, required: null, ignored: false, unused: n >= 5 && filled.length === 0,
    dupGroups: null, dupItems: null, outliers: 0, examples: null, labelVariants: null, invalid: null,
    shape: null, shapeShare: null, inactive: null, min: null, max: null, median: null, dateMin: null, dateMax: null, rules: null
  };
  const ignored = (rules.ignoreColumns[bid] || []).includes(id);
  if (ignored) p.ignored = true;
  if (!n || ignored || isLog) return p;
  const notes = [];

  // Nulls where there should not be nulls
  const explicit = (rules.requiredColumns[bid] || []).includes(id);
  const skipNull = ['system', 'derived', 'checkbox', 'file', 'other'].includes(cls) || id === 'name';
  if (explicit && cls !== 'system' && empty.length) {
    p.required = 'rule'; notes.push('required');
    for (const r of empty) flag(r, 'Null', title, 'required column is empty', 'rule');
  } else if (explicit) {
    p.required = 'rule'; notes.push('required');
  } else if (!skipNull && n >= rules.suggestMinItems && fillRate >= rules.suggestThreshold && empty.length) {
    p.required = 'suggested'; notes.push('suggested required');
    const d = `empty in a column filled on ${Math.round(fillRate * 100)}% of items`;
    for (const r of empty) flag(r, 'Null', title, d, 'suggested');
  }

  // Distribution
  let groups = [];
  if (cls !== 'longtext' && filled.length) {
    groups = [...groupBy(filled, r => r.cells.get(id).text).entries()].sort((a, b) => b[1].length - a[1].length);
    p.distinct = groups.length;
    if (groups.length / filled.length <= 0.9) p.top = limit(groups.slice(0, 8).map(([k, v]) => `${limit(k, 40)} (${v.length})`).join('; '), 200);
  }

  // Label spelling variants ("On Track" vs "on track ")
  if (cls === 'category' && groups.length > 1) {
    const sets = [...groupBy(groups.filter(([k]) => k), ([k]) => normKey(k)).entries()].filter(([k, v]) => k && v.length > 1);
    if (sets.length) {
      p.labelVariants = limit(sets.slice(0, 6).map(([, v]) => v.map(([k]) => k).join(' / ')).join('; '), 200);
      notes.push('standardise labels');
      for (const [, v] of sets) {
        const sorted = [...v].sort((a, b) => b[1].length - a[1].length);
        const main = sorted[0][0];
        for (const [label, rs] of sorted.slice(1)) for (const r of rs) flag(r, 'Label', title, `"${label}" is a variant of "${main}"`);
      }
    }
  }

  // Text: duplicates, email validity, format outliers
  if (cls === 'text' && filled.length >= 2) {
    const sub = board.type === 'sub_items_board' && id === 'name';
    const dg = [...groupBy(filled.filter(r => normKey(r.cells.get(id).text)), r => `${sub ? r.parent : ''}|${normKey(r.cells.get(id).text)}`).values()].filter(g => g.length > 1);
    p.dupGroups = dg.length;
    p.dupItems = dg.reduce((a, g) => a + g.length, 0);
    const uniq = p.distinct / filled.length;
    const keyLike = (id === 'name' && uniq >= 0.8) || (filled.length >= 10 && uniq >= 0.9);
    const hasExplicitKey = (rules.keyColumns[bid] || []).length > 0;
    if (dg.length && keyLike && !hasExplicitKey) {
      notes.push('unique');
      for (const g of dg) for (const r of g) flag(r, 'Duplicate', title, `same value as ${g.length - 1} other item(s): ${limit(r.cells.get(id).text, 60)}`);
    }
    if (col.type === 'email') {
      const bad = filled.filter(r => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(r.cells.get(id).text));
      p.invalid = bad.length; notes.push('valid email');
      for (const r of bad) flag(r, 'Format', title, `"${limit(r.cells.get(id).text, 60)}" is not a valid email address`);
    }
    const meanLen = filled.reduce((a, r) => a + r.cells.get(id).text.length, 0) / filled.length;
    if (filled.length >= 10 && meanLen <= 60 && (col.type === 'text' || col.type === 'name')) {
      const sg = [...groupBy(filled, r => shapeOf(r.cells.get(id).text)).entries()].sort((a, b) => b[1].length - a[1].length);
      const [domShape, domItems] = sg[0];
      const share = domItems.length / filled.length;
      const example = limit(domItems[0].cells.get(id).text, 40);
      p.shape = `${domShape}  e.g. ${example}`; p.shapeShare = Math.round(share * 1000) / 1000;
      if (share >= 0.6) {
        const rare = sg.filter(([, v]) => v.length / filled.length < 0.1).flatMap(([, v]) => v);
        for (const r of rare) flag(r, 'Format', title, `"${limit(r.cells.get(id).text, 50)}" does not match the usual format (e.g. ${example})`);
        if (rare.length) { p.outliers += rare.length; p.examples = limit(rare.slice(0, 4).map(r => limit(r.cells.get(id).text, 30)).join('; '), 160); }
        notes.push(`format like "${example}"`);
      }
    }
  }

  // Numbers
  let numeric = cls === 'number';
  if (cls === 'derived' && filled.length) numeric = filled.filter(r => r.cells.get(id).num != null).length / filled.length >= 0.8;
  if (numeric) {
    const pairs = filled.filter(r => r.cells.get(id).num != null).map(r => ({ r, v: r.cells.get(id).num }));
    if (pairs.length) {
      const st = numStats(pairs.map(x => x.v), rules.iqrMultiplier);
      p.min = st.min; p.max = st.max; p.median = st.median;
      if (pairs.length >= rules.outlierMinN && st.iqr > 0) {
        const ext = pairs.filter(x => x.v < st.low || x.v > st.high);
        p.outliers += ext.length;
        p.examples = limit(ext.slice(0, 4).map(x => `${limit(x.r.name, 30)}=${fmtNum(x.v)}`).join('; '), 160);
        notes.push(`range ${fmtNum(st.low)} to ${fmtNum(st.high)}`);
        if (cls === 'number') for (const x of ext) flag(x.r, 'Outlier', title, `${fmtNum(x.v)} is outside the usual range ${fmtNum(st.low)} to ${fmtNum(st.high)}`);
      }
      const outlierRecs = new Set(r_flagged(pairs, st, rules));
      const neg = pairs.filter(x => x.v < 0 && !outlierRecs.has(x.r));
      if (cls === 'number' && neg.length && neg.length / pairs.length <= 0.05 && pairs.length >= rules.outlierMinN) {
        notes.push('no negatives');
        for (const x of neg) flag(x.r, 'Outlier', title, `negative value ${fmtNum(x.v)} where at least 95% of the values are positive`);
      }
    }
  }

  // Dates
  const farPast = Date.UTC(2015, 0, 1), farFuture = nowMs + 3 * 365 * DAY;
  if (cls === 'date') {
    const pairs = filled.filter(r => r.cells.get(id).ms != null).map(r => ({ r, ms: r.cells.get(id).ms }));
    if (pairs.length) {
      p.dateMin = ymd(Math.min(...pairs.map(x => x.ms))); p.dateMax = ymd(Math.max(...pairs.map(x => x.ms)));
      for (const x of pairs.filter(y => y.ms < farPast || y.ms > farFuture)) {
        p.outliers++;
        flag(x.r, 'DateRange', title, `${ymd(x.ms)} is outside the expected range of 2015 to ${new Date(farFuture).getUTCFullYear()}`);
      }
      if (pairs.length >= rules.outlierMinN) {
        const st = numStats(pairs.map(x => x.ms / DAY), rules.iqrMultiplier);
        if (st.iqr > 0) {
          for (const x of pairs.filter(y => y.ms >= farPast && y.ms <= farFuture && (y.ms / DAY < st.low || y.ms / DAY > st.high))) {
            p.outliers++;
            flag(x.r, 'Outlier', title, `${ymd(x.ms)} is far from the other dates in this column`);
          }
        }
      }
      notes.push(`dates between 2015 and ${new Date(farFuture).getUTCFullYear()}`);
    }
  }

  // Timelines
  if (cls === 'timeline') {
    const cells = filled.map(r => ({ r, c: r.cells.get(id) }));
    for (const x of cells.filter(y => y.c.from != null && y.c.to != null && y.c.to < y.c.from)) {
      p.outliers++; flag(x.r, 'Timeline', title, `end ${ymd(x.c.to)} is before start ${ymd(x.c.from)}`);
    }
    for (const x of cells.filter(y => (y.c.from != null && (y.c.from < farPast || y.c.from > farFuture)) || (y.c.to != null && (y.c.to < farPast || y.c.to > farFuture)))) {
      p.outliers++; flag(x.r, 'DateRange', title, `${ymd(x.c.from)} to ${ymd(x.c.to)} is outside the expected date range`);
    }
    const froms = cells.map(x => x.c.from).filter(v => v != null), tos = cells.map(x => x.c.to).filter(v => v != null);
    if (froms.length) p.dateMin = ymd(Math.min(...froms));
    if (tos.length) p.dateMax = ymd(Math.max(...tos));
    const durs = cells.filter(x => x.c.dur != null && x.c.dur >= 0);
    if (durs.length >= rules.outlierMinN) {
      const st = numStats(durs.map(x => x.c.dur), rules.iqrMultiplier);
      if (st.iqr > 0) for (const x of durs.filter(y => y.c.dur > st.high)) {
        p.outliers++;
        flag(x.r, 'Outlier', title, `duration ${Math.round(x.c.dur)} days is much longer than usual (median ${Math.round(st.median)})`);
      }
    }
    notes.push('end after start');
  }

  // People: deactivated or unknown users still assigned
  if (cls === 'people') {
    let inactive = 0;
    for (const r of filled) for (const pid of r.cells.get(id).persons) {
      const u = userMap.get(pid);
      if (!u || u.enabled === false) { inactive++; flag(r, 'InactiveOwner', title, `${u ? u.name : `user ${pid}`} is deactivated or no longer in the account`); }
    }
    p.inactive = inactive; notes.push('active users only');
  }

  p.rules = limit(notes.join('; '), 200);
  return p;
}

// ---- board analysis ---------------------------------------------------------------------------

function analyseBoard(board, rawItems, ctx) {
  const { rules, nowMs } = ctx;
  const bid = String(board.id);
  const columns = (board.columns || []).filter(c => c && !c.archived);
  const colClass = new Map(columns.map(c => [String(c.id), classOf(c.type)]));
  const isLog = (rules.logBoardIds || []).map(String).includes(bid);
  const recs = rawItems.map(it => toRecord(it, colClass));
  const ownerCol = pickOwnerColumn(columns, rules.ownerColumns[bid]);

  for (const r of recs) {
    if (ownerCol) {
      const c = r.cells.get(String(ownerCol.id));
      if (c) r.owners = [...c.persons, ...c.teams.map(t => `team:${t}`)];
    }
  }

  const profiles = [];
  for (const col of columns) {
    try { profiles.push(measureColumn(board, col, recs, ctx, isLog)); }
    catch (e) { profiles.push({ id: String(col.id), title: col.title, type: col.type, cls: classOf(col.type), items: recs.length, error: e.message }); }
  }

  // Explicit duplicate key (composite of columns chosen by the admin)
  const keyCols = (rules.keyColumns[bid] || []).map(String);
  if (keyCols.length && !isLog) {
    const keyOf = r => keyCols.map(k => normKey((r.cells.get(k) || {}).text)).join('|');
    const labels = keyCols.map(k => (columns.find(c => String(c.id) === k) || { title: k }).title).join(' + ');
    const groups = [...groupBy(recs.filter(r => keyOf(r).replace(/\|/g, '')), keyOf).values()].filter(g => g.length > 1);
    for (const g of groups) for (const r of g) flag(r, 'Duplicate', labels, `same ${labels} as ${g.length - 1} other item(s)`, 'rule');
  }

  const liveGroups = (board.groups || []).filter(g => g && !g.archived && !g.deleted);
  const usedGroups = new Set(rawItems.map(it => it.group && it.group.id));
  const staleCutoff = nowMs - rules.staleDays * DAY;
  const errorRows = isLog ? recs.filter(r => ERROR_ROW_PATTERN.test(r.name)).length : 0;

  return {
    board: {
      id: bid, name: board.name, type: board.type, state: board.state, folderId: board.board_folder_id ? String(board.board_folder_id) : null,
      workspaceId: board.workspace_id ? String(board.workspace_id) : null,
      items: recs.length, itemsReported: board.items_count == null ? null : board.items_count,
      groups: liveGroups.length, emptyGroups: liveGroups.filter(g => !usedGroups.has(g.id)).length,
      columns: columns.length, unusedColumns: profiles.filter(p => p.unused && !p.ignored && !['system', 'file', 'other'].includes(p.cls) && p.id !== 'name').length,
      ownerColumn: ownerCol ? { id: String(ownerCol.id), title: ownerCol.title } : null,
      peopleColumns: columns.filter(c => classOf(c.type) === 'people').map(c => c.title),
      boardOwners: (board.owners || []).filter(Boolean).map(o => ({ id: String(o.id), name: o.name })),
      stale: recs.filter(r => r.updatedMs != null && r.updatedMs < staleCutoff).length,
      isLog, errorRows, status: 'OK'
    },
    columns: profiles,
    items: recs.map(r => ({
      id: r.id, n: limit(r.name, 120), g: r.group, p: r.parent, o: r.owners, c: r.creator, u: ymd(r.updatedMs), f: r.flags
    }))
  };
}
