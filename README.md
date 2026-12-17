# Data Health Check

A monday board view that scans the boards in chosen workspaces for data quality issues (missing values,
duplicates, outliers, format and date problems, inactive owners), shows who owns the items that need attention,
and checks board access against a role matrix (Access tab). It also has a governance guide and a guided tour.

## Status

- Taken from the app's current single-file version (received 14 Dec 2026) and split into the files below.
  The code is unchanged apart from three deliberate edits (below). Checked side by side against the original:
  every tab, every Access and governance section, the tour and a full scan gave identical results.
- That file is still the built single-file form: its comments refer to a server version (`src/monday.js`,
  `src/scan.js`). If a project with those files exists, it is the real source.
- Repository changes on top of that version: the API version is fixed to 2026-07 and errors are reported through
  `js/monitoring.js` (both below).

Deliberate edits made while splitting, none of which changes behaviour:
1. The demo results and the default access matrix were blocks inside the page; they are now
   `js/dhc-demo-data.js` and `js/dhc-access-matrix.js`, read into the app exactly as before.
2. `niceName()` was defined twice with identical behaviour (backend and screen). One copy is kept, in `dhc-access.js`.
3. `API_VERSION`, `ADMIN_USER_IDS` and `STALE_DAYS` moved from the backend to `dhc-config.js`.

## Files

| File | What it holds |
|---|---|
| `index.html` | Page shell; loads the files below in order |
| `css/dhc-styles.css` | All styles |
| `js/monitoring.js` | Error monitoring (loaded first) |
| `js/vendor/monday-sdk-js-0.5.9.min.js` | The monday SDK, exactly as bundled in the app |
| `js/dhc-config.js` | Default sources and rules, scan limits, API version, extra admin user ids, cache age |
| `js/dhc-engine.js` | Data quality checks for one board (no network code) |
| `js/dhc-monday-api.js` | monday queries, fetchers, error text and retry classification |
| `js/dhc-scan.js` | Find boards in scope, audit each one, build the snapshot |
| `js/dhc-demo-data.js` | Sample results shown when the app is opened outside monday |
| `js/dhc-access-matrix.js` | Default roles, board types and access levels for the Access tab |
| `js/dhc-backend.js` | Call tracking, storage, API client, saved settings, scan runner, routes |
| `js/dhc-access.js` | Access checks: read who is on each board, compare with the matrix, plan and apply fixes |
| `js/dhc-bridge.js` | `window.B`, the backend functions the screen calls |
| `js/dhc-ui-core.js` | Screen state, labels, helpers, data loading |
| `js/dhc-ui-views.js` | Overview, Boards, Owners, Items, Sources, Rules and Run log tabs, and `render()` |
| `js/dhc-ui-governance.js` | Governance guide |
| `js/dhc-ui-tour.js` | Guided tour |
| `js/dhc-ui-access.js` | Access tab screens |
| `js/dhc-ui-diagnostics.js` | Hover explanations, start-up checklist and diagnostics |
| `js/dhc-ui-events.js` | Clicks, inputs, run log tools, error capture, start-up (loaded last) |

The load order in `index.html` matters. All files share one scope, so a new top-level name must not reuse one
from another file. (In the single file the backend and screen had separate scopes; this was checked, and no
name the screen uses changes meaning now that they share one.)

## monday.com API version

All monday.com calls use API version **2026-07**, the same as the n8n workflows (handover document, Section 9.1).
It is set in `js/dhc-config.js` (`const API_VERSION = '2026-07';`). `js/dhc-backend.js` applies it with
`monday.setApiVersion()` straight after the SDK is created and also passes it on each query, so every call uses it.

The Access tab is the exception: board roles need API version **2026-10**, so its calls pass that version
themselves (`RBAC_API_VERSION` in `js/dhc-access.js`). A version passed on a call takes precedence over the
app-wide one. Those calls also need the `boards:write` scope and a monday plan with board roles.

To move to a newer API version, change `API_VERSION` in `js/dhc-config.js`, test on a test board, and release.

## Error monitoring

`js/monitoring.js` is loaded first (same file as the Leadership report). Failed monday calls are reported once
after their retries are used up, and load failures are reported with a short label. If the file fails to load,
do-nothing stand-ins in the app keep it working.

## Deploying

Every push to `main` deploys automatically through `.github/workflows/deploy.yml`, which uses Holden's shared
monday deploy workflow (`Holden-Installations/shared-workflows`). Pull requests into `main` run the same checks.
It can also be started by hand from the Actions tab.

- `app_id` in `deploy.yml` must be the Data Health Check app id from the monday developer centre.
- The `MONDAY_API_TOKEN` organisation secret is used; its monday user must be a collaborator on the app.

When you change a file, bump the `?v=` stamp in `index.html` (currently `20261214`) so browsers fetch the new copy.
