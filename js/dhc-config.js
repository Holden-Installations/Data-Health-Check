/* Data Health Check — dhc-config.js
 * Defaults and limits. Sources and rules can also be changed in the app (Sources and Rules tabs);
 * those choices are saved in monday storage and override the defaults here.
 */
'use strict';

// Defaults and limits. Everything here can be overridden in the app (Sources and Rules tabs).

const DEFAULT_SOURCES = {
  workspaceIds: ['6915398', '6060572'], // every board in these workspaces is a data source
  includeBoardIds: [],       // extra boards from anywhere in the account
  excludeBoardIds: [],       // boards to leave out of the audit
  includeInactive: false     // archived and deleted boards and items are left out unless this is on
};

const DEFAULT_RULES = {
  suggestThreshold: 0.9,  // a column filled on at least this share of items is a "suggested required" column
  suggestMinItems: 10,    // ...but only on boards with at least this many items
  outlierMinN: 20,        // numeric, date and duration outlier tests need at least this many values
  iqrMultiplier: 3,       // fence = Q1 - k*IQR and Q3 + k*IQR
  staleDays: 180,         // items not updated for this long count as stale
  logBoardIds: [],        // boards where automations write rows, as opposed to business data
  requiredColumns: {},    // { boardId: [columnId] } columns that must never be empty
  ignoreColumns: {},      // { boardId: [columnId] } columns skipped by every check
  keyColumns: {},         // { boardId: [columnId] } columns that together identify an item (duplicate test)
  ownerColumns: {},       // { boardId: columnId } people column used as the item owner
  verbose: false          // record every API call and board result in the run log
};

const SCAN = {
  itemsPageSize: 200,
  maxRetries: 6,
  batchBudgetMs: 150000,       // time spent on boards in one queue message (monday code request limit is 300s)
  leaseMs: 280000,             // a batch holds the scan for this long, so duplicate queue deliveries do nothing
  staleRunMs: 30 * 60 * 1000,  // a "running" scan with no heartbeat for this long can be replaced
  logCap: 400,
  logCapVerbose: 2500,
  logDetailCap: 1500
};

const ERROR_ROW_PATTERN = /\b(error|exception|failed|failure|too many requests|doesn't exist|concurrency limit|timed? ?out)\b/i;
const TEST_NAME_PATTERN = /(^|[\s|_-])(test|tmp|temp|sandbox|copy of|duplicate of)([\s|_-]|\d|$)/i;

// ---- standalone settings -------------------------------------------------------------------
const API_VERSION = '2026-07'; // fixed to match the n8n workflows (handover doc Section 9.1); the Access tab uses 2026-10 for board roles
const ADMIN_USER_IDS = [];     // extra user ids that may run refreshes or change settings, as strings
const STALE_DAYS = 7;          // the cache counts as stale after this many days
