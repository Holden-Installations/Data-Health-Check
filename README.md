# Data Health Check

A monday board view that scans the boards in chosen workspaces for data quality issues (missing values,
duplicates, outliers, format and date problems, inactive owners) and shows who owns the items that need attention.

## Status: rebuilt from the deployed app, not deployed from here yet

The deployed app is a single built `index.html`. While the original source was unavailable, that file was
downloaded (10 Dec 2026) and split into the files below. The code is unchanged: it was checked to render every
tab identically and to produce identical scan results. When the original source arrives, compare it with this
repo before replacing anything; if the source has a build step, the deploy pipeline will need to run it.

## Files

| File | What it holds |
|---|---|
| `index.html` | Page shell; loads the files below in order |
| `css/dhc-styles.css` | All styles |
| `js/vendor/monday-sdk-js-0.5.9.min.js` | The monday SDK, exactly as bundled in the deployed app |
| `js/dhc-config.js` | Default sources and rules, scan limits, API version, extra admin user ids, cache age |
| `js/dhc-engine.js` | Data quality checks for one board (no network code) |
| `js/dhc-monday-api.js` | monday queries, fetchers, error text and retry classification |
| `js/dhc-scan.js` | Find boards in scope, audit each one, build the snapshot |
| `js/dhc-demo-data.js` | Sample results shown when the app is opened outside monday |
| `js/dhc-backend.js` | Storage, API client, saved settings, scan runner, routes (exposes `window.B`) |
| `js/dhc-ui-core.js` | Screen state, labels, helpers, data loading |
| `js/dhc-ui-views.js` | Every tab and panel, and `render()` |
| `js/dhc-ui-events.js` | Clicks, inputs, run log tools, error capture, start-up |

Load order in `index.html` matters: config, engine, API, scan, demo data and backend come before the screen files.
All files share one scope, so a new top-level name must not reuse one from another file.

## monday.com API version

All monday.com calls use API version **2026-07**, the same as the n8n workflows (handover document, Section 9.1).
It is set in `js/dhc-config.js` (`const API_VERSION = '2026-07';`). `js/dhc-backend.js` applies it with
`monday.setApiVersion()` straight after the SDK is created and also passes it on each query, so every call uses it.

To move to a newer API version, change `API_VERSION` in `js/dhc-config.js`, test on a test board, and release.

## Deploying

`.github/workflows/deploy.yml` uses Holden's shared monday deploy workflow, but **only runs when started by
hand** (Actions tab > Data Health Check CI/CD > Run workflow). Pushes to `main` do not deploy.

Before the first deploy:
1. Set `app_id` in `deploy.yml` to the Data Health Check app id from the monday developer centre.
2. The `MONDAY_API_TOKEN` organisation secret must be available to this repository.
3. To deploy on every push, add the `push` and `pull_request` triggers described at the top of `deploy.yml`.

When you change a file, bump the `?v=` stamp in `index.html` (currently `20261210`) so browsers fetch the new copy.
