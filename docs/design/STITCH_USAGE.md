# Stitch design provenance and MCP setup

## Actual activity

On 2026-12-21 the repository was inspected and contained no approved Stitch designs, exported images, HTML or design files. The user confirmed that no design existed, asked for MCP configuration, and delegated the remaining design work. The implementation therefore uses newly generated Stitch designs rather than claiming to reproduce nonexistent prior approvals.

Google Stitch MCP was authenticated through a local user environment variable. Its `initialize` request returned HTTP 200, and `tools/list` exposed the available project/design/export tools. A private project was created, followed by one `generate_screen_from_text` call requesting matching login and registration screens. The actual generated HTML and PNG assets were retrieved with `download_file`. No generation was fabricated or attributed to Code0.

- Project: `12773561631562897055` — CloudLedger — Phase 2 Authentication; visibility returned `PRIVATE`.
- Login screen: `877d77e6a73944f5a695a742a0bcce97`.
- Registration screen: `1cb914e35fdb4c6ea5f5ff56ff939084`.
- Shared design system: `assets/950d252d87484f0cb78b9589625be800`.
- Project URL: <https://stitch.withgoogle.com/projects/12773561631562897055> (requires the owning account).

The generator reported that both screens share the dark teal story panel, pale mint headline accent, warm light form surface, Inter typeface, infrastructure motif and mobile brand header. It offered optional login error-state, mobile registration and dashboard follow-ups; those generation suggestions were not executed. Phase 3/dashboard analytics were not started. Real error/mobile behavior is implemented and tested in React.

## Archived sources and implementation

The `stitch/` directory contains the unchanged exported `login.html`, `register.html`, their PNG previews, `design-system.json` and the exact nonsecret `request.json`. These are reference artifacts; the application does not run their CDN scripts or static form handlers. Prettier excludes this directory to retain source fidelity.

React translates them into `AuthLayout`, `Brand`, `AuthField` and the shared `AuthPage`. Tailwind 4 compiles the styles locally, Lucide replaces Material Symbols, and Inter is bundled through `@fontsource-variable/inter` rather than fetched from Google at runtime. Responsive sizing and form states are implemented with working routes, session context and backend communication.

The generated references contain unsupported IAM/encryption claims in their footer. The live application replaces those with accurate private-workspace copy: Phase 2 has no provider integration. Controls for unsupported social login, password recovery and terms acceptance were not added. Existing public Phase 1 views retain their layout.

| Reusable token | Value                                   |
| -------------- | --------------------------------------- |
| `ink`          | `#12282c`                               |
| `accent`       | `#087f70`                               |
| `mint`         | `#a6e8cb`                               |
| `canvas`       | `#fafbf8`                               |
| `line`         | `#dfe6e1`                               |
| `muted`        | `#64756f`                               |
| `font-auth`    | bundled Inter Variable, system fallback |

Browser screenshots of the implemented desktop login and mobile registration are produced in ignored `test-results/`. They were visually reviewed alongside the exported reference. No claim of a separate user visual sign-off or pixel-perfect screenshot comparison is made.

## MCP configuration

The repository's `.codex/config.toml` contains only:

```toml
[mcp_servers.stitch]
url = "https://stitch.googleapis.com/mcp"
env_http_headers = { "X-Goog-Api-Key" = "STITCH_API_KEY" }
```

This machine also has the same entry in its local user-level Codex configuration. `codex mcp get stitch` confirmed it is enabled with streamable HTTP and an environment-backed API-key header. The key value is stored only in the local Windows user environment, not in source, application configuration, the lockfile, or these documents. Restart Codex/its host after changing the user environment to load the native connection. Because a credential was pasted into chat during setup, rotation was recommended; no rotation is claimed.

For future use, create or rotate the key in Stitch Settings → API Keys and set `STITCH_API_KEY` locally. Never paste keys into project files or commit them. The optional `scripts/stitch.mjs` helper reads only the process environment and supports MCP tool discovery/calls; it is not a runtime app dependency. In a fresh PowerShell, load an existing user value without printing it:

```powershell
$env:STITCH_API_KEY = [Environment]::GetEnvironmentVariable('STITCH_API_KEY', 'User')
node scripts/stitch.mjs tools/list
codex mcp get stitch
```

Connection and export behavior follows [Google's Stitch MCP setup](https://stitch.withgoogle.com/docs/mcp/setup) and [official Stitch skills setup](https://github.com/google-labs-code/stitch-skills). No extra plugin was installed; directory discovery found no matching Stitch plugin, so the official remote MCP protocol was used directly.

## Phase 3 — actual design generation and export

On 2026-12-21 the existing authentication PNG/HTML exports, theme tokens and shared design-system asset were inspected. The configured Google Stitch remote MCP was used with the locally stored environment-backed credential. No key was printed or added to the repository. One successful `generate_screen_from_text` call reused project `12773561631562897055` and design system `assets/950d252d87484f0cb78b9589625be800`, requesting four complete desktop screens with responsive behavior.

| Screen                  | Actual screen ID                   | Archived files                              |
| ----------------------- | ---------------------------------- | ------------------------------------------- |
| Cloud Accounts          | `b5e28e08b87f4cc8b9ae0145330d5314` | `stitch-phase3/cloud-accounts.html`, `.png` |
| Add Cloud Account       | `99b7b5e07aa14647b7f8b88096c5a652` | `stitch-phase3/add-account.html`, `.png`    |
| Billing Import          | `b6ca2945800440138a96ae39fdecbee6` | `stitch-phase3/billing-import.html`, `.png` |
| Synchronization History | `fdc8812bd6ee43bf8c4e1a879f9916f5` | `stitch-phase3/sync-history.html`, `.png`   |

The generation returned all four completed designs, extending the prior Inter/slate/teal system with a dark navigation rail, analytical tables, asymmetric source/activity layout, provider badges, upload schema panel, validation ledger and history filters. Each actual HTML and PNG was downloaded through MCP `download_file`. `stitch-phase3/request.json` preserves the exact nonsecret request and `manifest.json` preserves screen/file identifiers and dimensions. The existing Phase 2 design-system export remains the shared theme source. Raw exports are excluded from formatting to preserve provenance.

The generator returned screens in a different order than the prompt. Export filenames were corrected against actual screen titles; the reusable exporter now maps titles rather than relying on array position. No design was regenerated to hide that ordering issue. Source PNGs and implemented desktop/mobile screenshots were inspected locally. This records acceptance as the implementation reference under the user's delegated design task, not a separate user visual approval or pixel-perfect assertion.

Runtime React follows those source layouts and tokens using `ControlRoomLayout`, billing UI primitives, account/add/import/history pages and the account-detail ledger. Differences are functional adaptations: the existing cloud wordmark/Lucide icons are retained; real user/workspace/source names replace sample identities; no fake production environment or cloud credentials are shown; all cost values come from backend data; design-only Live/Loading/Empty/Error toggles and Simulate clean file controls are omitted. CSV status is upload-only and synthetic rows remain labeled DEMO. The daily cost series and current-month source comparison use actual normalized records, not design example figures.

Automated Chromium workflows capture implemented `cloud-accounts.png`, `billing-import.png` and `billing-mobile.png` under ignored `test-results/`. Desktop and mobile layouts were reviewed against the exports; mobile overflow, form workflows, import validation and authoritative totals were exercised. The generator's textual use of the word published describes its design output; no website deployment or change to private project visibility is claimed. No Code0 usage occurred.

## Phase 4 — actual analytics design generation

On 2026-12-21, one successful `generate_screen_from_text` call through the configured official Stitch remote MCP reused project `12773561631562897055` and the existing design system `assets/950d252d87484f0cb78b9589625be800`. Existing auth/billing sources and theme tokens were inspected first. The native Stitch namespace was not exposed in this session, so the existing project helper called the same official remote JSON-RPC MCP endpoint using the environment-backed local credential. No credential was printed or exported into source files.

| Screen                                    | Actual ID                          | Exported source                                 |
| ----------------------------------------- | ---------------------------------- | ----------------------------------------------- |
| CloudLedger — Cost Explorer Workspace     | `5d932672ff54476c874afdceff6ed60a` | `stitch-phase4/cost-explorer.html`, `.png`      |
| CloudLedger — Cost Explorer Investigation | `11f6c29110c846ffbcd7748363aa0613` | `stitch-phase4/cost-investigation.html`, `.png` |
| CloudLedger — Forecasting                 | `d2e1a5e0da6544deae27192878a61d64` | `stitch-phase4/forecast.html`, `.png`           |

Each HTML and PNG was downloaded with MCP `download_file`, not reconstructed locally. `stitch-phase4/request.json` archives the exact nonsecret generation arguments and `manifest.json` records actual screen/file IDs, titles and dimensions. All three rendered source PNGs were inspected. The title-based exporter was extended for analytics screens because generation order is not a reliable filename mapping. Raw sources remain excluded from formatting.

The implementation adopts the data-rich filter ribbon, financial summary strip, dominant timeline, asymmetric allocation/ranked-service panels, region/variance/calendar sections, investigation attribution panels, sortable ledger and forecast methodology layout. It preserves Inter, ink/teal/mint/canvas tokens, restrained borders/radii, tabular USD typography and the existing narrow navigation. Light/dark compatibility is scoped to analytics; mobile layouts stack without page overflow and retain keyboard-accessible group controls.

Runtime adaptations are explicit: design sample figures and fake ledger/live states are replaced by server results; forecasts require real coverage; unsupported confidence/causation claims are absent; the forecast reference does not claim a full per-account forecast table or prior-month projected trajectory that the API does not compute. The existing CloudLedger cloud mark and account/session footer remain. Shared component layouts provide investigation mode without duplicating financial logic. Exact-match text inputs support high-cardinality dimensions; Unallocated and account filters are also reachable through grouping/drilldown. There is no design-only state simulator.

Chromium workflows produced `analytics-investigation-dark.png`, `forecast.png` and `analytics-mobile.png` under ignored `test-results/`; these were inspected against the actual source designs. Tests exercise backend-authoritative values, filters, drilldown, CSV, session refresh, charts, theme controls, mobile overflow and error states. This is implementation-reference acceptance under the user's delegated design task, not a claim of separate user visual approval or exact pixel equivalence. No app deployment or Code0 extension use occurred.

## Phase 5 — actual budget & alert design generation

On 2026-12-21, one successful `generate_screen_from_text` call via `scripts/stitch.mjs` against the official Stitch remote MCP endpoint reused project `12773561631562897055` and shared design system `assets/950d252d87484f0cb78b9589625be800`, using the local environment-backed `STITCH_API_KEY` (never printed or committed).

| Screen                                    | Actual ID                          | Exported source                                |
| ----------------------------------------- | ---------------------------------- | ---------------------------------------------- |
| CloudLedger — Budget Management Workspace | `984d92e663ad4fce8999c6c4caf739c7` | `stitch-phase5/budgets-workspace.html`, `.png` |
| CloudLedger — Budget Alert Center         | `164b80cd97a64a7eb6dbc9644346851a` | `stitch-phase5/budget-alerts.html`, `.png`     |
| CloudLedger — Budget Detail & History     | `a75eae9f4e7d45e1875409ad4ea1998a` | `stitch-phase5/budget-detail.html`, `.png`     |
| CloudLedger — Create / Edit Budget        | `1e852da2b3584a399d2dc52591f0961d` | `stitch-phase5/budget-form.html`, `.png`       |

All four HTML and PNG assets were downloaded via MCP `download_file` and mapped by screen title using `scripts/export-stitch.mjs`. `stitch-phase5/request.json` preserves the nonsecret request and `manifest.json` records actual IDs and dimensions. Raw exports are excluded from formatting in `.prettierignore`.

Runtime React pages (`BudgetsPage`, `BudgetFormPage`, `BudgetDetailPage`, `BudgetAlertsPage`) and `ControlRoomLayout` (with Budgets & Alerts navigation plus unread badge polling) adapt the layouts using the existing theme tokens, Inter typography, tabular USD display, accessible progress bars, keyboard-friendly forms, and light/dark compatibility. Sample design figures are replaced exclusively by live backend API responses. No Code0 extension usage occurred.

## Phase 6 — actual anomaly detection design generation

On 2026-12-21, one successful `generate_screen_from_text` call via `scripts/stitch.mjs` against the official Stitch remote MCP endpoint reused project `12773561631562897055` and design system `assets/950d252d87484f0cb78b9589625be800`, using the local environment-backed `STITCH_API_KEY` (never printed or committed).

| Screen                                           | Actual ID                          | Exported source                                    |
| ------------------------------------------------ | ---------------------------------- | -------------------------------------------------- |
| CloudLedger — Anomaly Detection Workspace        | `e1574d0079884e7391afdb1e54cf8dfa` | `stitch-phase6/anomalies-workspace.html`, `.png`   |
| CloudLedger — Anomaly Investigation and Evidence | `765f9c577c2c4a15a773bb486b937906` | `stitch-phase6/anomaly-investigation.html`, `.png` |
| CloudLedger — Anomaly Review and Resolution      | `f321ae2572784fa1a35e6ef0b91e7da7` | `stitch-phase6/anomaly-review.html`, `.png`        |

All three HTML and PNG assets were downloaded via MCP `download_file` and mapped by screen title using `scripts/export-stitch.mjs`. `stitch-phase6/request.json` and `manifest.json` preserve the nonsecret request and actual metadata. Raw exports are excluded from formatting. React pages (`AnomaliesPage`, `AnomalyDetailPage`) and `AnomalyUI` adapt these designs with real backend data, explicit chart gaps for missing dates, and no hardcoded anomaly figures. No Code0 usage occurred.

## Phase 7 — actual resource optimization & advisor design generation

On 2026-12-21, one successful `generate_screen_from_text` call via `scripts/stitch.mjs` against the official Stitch remote MCP endpoint reused project `12773561631562897055` and design system `assets/950d252d87484f0cb78b9589625be800`, using the local environment-backed `STITCH_API_KEY` (never printed or committed).

| Screen                                                | Actual ID                          | Exported source                                     |
| ----------------------------------------------------- | ---------------------------------- | --------------------------------------------------- |
| CloudLedger — Resource Inventory Workspace            | `0a0b18339f2f400b92230d9ee24224ff` | `stitch-phase7/resource-inventory.html`, `.png`     |
| CloudLedger — Resource Optimization Dashboard         | `b0d42849ddf146d5be8b227c7d8eb0b1` | `stitch-phase7/optimization-dashboard.html`, `.png` |
| CloudLedger — Recommendation Investigation and Detail | `3ddf1f784afa4397a5038ebf1def3e77` | `stitch-phase7/recommendation-detail.html`, `.png`  |
| CloudLedger — Unified FinOps Advisor                  | `c55afbe3e16b4e02aed601d76efae021` | `stitch-phase7/finops-advisor.html`, `.png`         |

All four HTML and PNG assets were downloaded via MCP `download_file` and mapped by title using `scripts/export-stitch.mjs`. `stitch-phase7/request.json` and `manifest.json` archive the exact nonsecret request and metadata. Raw exports are excluded from formatting. React pages (`ResourcesPage`, `ResourceDetailPage`, `RecommendationsPage`, `RecommendationDetailPage`, `AdvisorPage`) adapt these layouts using live backend data, explicit missing-data gaps, non-overlapping savings summaries, and separated advisor impact types. No Code0 usage occurred.

## Phase 8 — actual executive dashboard & shell design generation

On 2026-12-21, one successful `generate_screen_from_text` call via `scripts/stitch.mjs` against the official Stitch remote MCP endpoint reused project `12773561631562897055` and design system `assets/950d252d87484f0cb78b9589625be800`, using the local environment-backed `STITCH_API_KEY` (never printed or committed).

| Screen                                               | Actual ID                          | Exported source                                |
| ---------------------------------------------------- | ---------------------------------- | ---------------------------------------------- |
| CloudLedger — Executive Dashboard                    | `beb2478dd0524e4ca938fa71f86f9c2c` | `stitch-phase8/dashboard-desktop.html`, `.png` |
| CloudLedger — Empty Workspace & First-Run Onboarding | `eab827f8da81465896d212aca1c9379e` | `stitch-phase8/empty-onboarding.html`, `.png`  |
| CloudLedger — Integrated Navigation & Product Shell  | `0d43e6d09b6d4ee8a43499d58fc36b05` | `stitch-phase8/navigation-shell.html`, `.png`  |
| CloudLedger — Mobile Executive Dashboard             | `5ddf89c0508045ffa42342a73c99985e` | `stitch-phase8/dashboard-mobile.html`, `.png`  |

All four HTML and PNG assets were downloaded via MCP `download_file` and mapped by screen title using `scripts/export-stitch.mjs`. `stitch-phase8/request.json` and `manifest.json` preserve the nonsecret request and actual IDs. Raw exports are excluded from formatting. Runtime `DashboardPage`, `DemoOnboarding`, and grouped `ControlRoomLayout` adapt these designs using live consolidated API results. No Code0 usage occurred.
