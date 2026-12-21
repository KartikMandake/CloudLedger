# Development log

## Phase 10 — 2026-12-21

### Scope and pre-release inspection

Started from clean committed Phase 9 `7f91ea9`. Verified Git remote (`origin`: `https://github.com/KartikMandake/CloudLedger.git`, currently **`PRIVATE`**, 7 commits ahead of `origin/main`), `gh` CLI auth (`KartikMandake`), absence of `render`/`atlas`/`mongosh` CLIs, Node `24` LTS status (`Krypton`, Maintenance LTS through April 30, 2028), MongoDB Atlas M0 replica-set transaction support (MongoDB 8.0), and Render Free-tier sleep/cold-start behavior (15 min inactivity, 30–60 s cold start). No new business features were added; no unauthorized remote push, repo visibility change, paid cloud resource, or public deployment occurred.

### Release preparation deliverables

- Added [render.yaml](../render.yaml) single-origin Node `24` LTS Blueprint (`plan: free`, `buildCommand: npm ci --include=dev && npm run build`, `startCommand: npm start`, `healthCheckPath: /api/health/ready`, `SERVE_CLIENT=true`, `TRUST_PROXY=1`, `DEMO_SYNC_ENABLED=false`, and `sync: false` secrets).
- Upgraded [.github/workflows/ci.yml](../.github/workflows/ci.yml) (`node-version-file: .nvmrc`, `permissions: contents: read`, `concurrency`, `npm audit --audit-level=high`, `MONGOMS_DOWNLOAD_DIR` cache safety, Playwright Chromium E2E).
- Captured 6 additional local production-build screenshots (`cost-explorer-desktop.png`, `forecast-desktop.png`, `budgets-desktop.png`, `anomaly-detail-desktop.png`, `recommendations-desktop.png`, `advisor-desktop.png`) under `docs/screenshots/` against Express `SERVE_CLIENT=true`.
- Added [DEPLOYMENT.md](DEPLOYMENT.md), [OPERATIONS_RUNBOOK.md](OPERATIONS_RUNBOOK.md), [DEMO_SCRIPT.md](DEMO_SCRIPT.md), and [INTERVIEW_GUIDE.md](INTERVIEW_GUIDE.md). Rewrote [README.md](../README.md) as the final evaluator presentation, added 4 Mermaid diagrams to [ARCHITECTURE.md](ARCHITECTURE.md), and updated [API.md](API.md), [TEST_REPORT.md](TEST_REPORT.md), [PRODUCTION_READINESS.md](PRODUCTION_READINESS.md), and [CODE0_USAGE.md](CODE0_USAGE.md).

### Final clean-install verification

Executed a genuine clean `npm ci` + full regression suite against the exact final release source on local Node `v26.4.0` (with Node `24` LTS pinned in `.nvmrc`, `render.yaml`, and CI):

- `npm ci`: exit `0` (`386` packages, `0` vulnerabilities, `86.60 s`)
- `npm run lint`: exit `0` (`0` warnings, `15.62 s`)
- `npm test`: **`58/58 passed`** (`6.00 s`)
- `npm run test:integration`: **`66/66 passed`** (`109.60 s`)
- `npm run build`: exit `0` (`2.13 s` Vite build)
- `npm audit`: exit `0` (`found 0 vulnerabilities`)
- `npm run test:e2e`: **`25/25 passed`** (`138.78 s`)
- `npm run format:check`: exit `0` after formatting new Markdown docs
- Secret scan: `0` matches across full reachable Git history

### Pending manual actions & Code0 disclosure

- Pushing `main` to `origin` (`KartikMandake/CloudLedger`), changing repository visibility (currently `PRIVATE`), creating release tag `v1.0.0`, provisioning MongoDB Atlas M0, deploying Render Blueprint, and running live smoke tests remain pending user authorization/external setup.
- **Code0 requirement**: `0` genuine Code0 VS Code Extension sessions have been completed across Phases 1–10 (honestly documented in [CODE0_USAGE.md](CODE0_USAGE.md)).

## Phase 9 — 2026-12-21

### Scope and baseline verification

Started from clean committed Phase 8 `494e096`. Executed full baseline regression suite sequentially before editing code: `lint` (0), `format:check` (0), `test` (54/54), `test:integration` (65/65), `build` (0), `npm audit` (0 vulns), `test:e2e` (25/25 in 101.98 s), and `npm ci --ignore-scripts --dry-run` (up to date). Conducted repository security, isolation, financial consistency, explain-plan, CSP, and full reachable Git history secret audits. Implemented only Phase 9 hardening, fixes, tests, load testing, and docs; no new business features or public deployment.

### Confirmed defects fixed (`CL9-001` – `CL9-010`)

- **HIGH `CL9-001`**: Fixed Advisor stale-evidence parity in `server/src/services/advisor.service.js` (`$972.00` vs `$832.00` divergence after aging a resource >7 days without reevaluation).
- **HIGH `CL9-002`**: Fixed concurrent sample-budget duplicate race in `server/src/services/dashboard.service.js` using immutable `Budget.onboardingKey: 'DEMO_SAMPLE'` with unique partial index `{ workspaceId: 1, onboardingKey: 1 }` (`archivedAt: null`) and E11000 handling.
- **MEDIUM `CL9-003`**: Tightened Helmet CSP (`font-src 'self' data:`, `connect-src 'self'`, `frame-ancestors 'none'`, prod-only `upgrade-insecure-requests` & HSTS), `X-Frame-Options: DENY`, and `Permissions-Policy: camera=(), microphone=(), geolocation=()`.
- **MEDIUM `CL9-004`**: Added strictly validated `TRUST_PROXY` (`false` or `1`–`5`), optional `SERVE_CLIENT=true` same-origin SPA fallback (keeping unknown `/api/*` returning JSON `404`), and `GET /api/health/ready` (`200`/`503`).
- **MEDIUM `CL9-005`**: Added `Cache-Control: no-store` to `server/src/routes/billing.routes.js`.
- **MEDIUM `CL9-006`**: Added strict UTC calendar-date validation (`isValidUtcDateKey`) rejecting impossible dates like `2026-02-31` in anomaly and optimization validators.
- **MEDIUM `CL9-007`**: Fixed dashboard active anomaly/recommendation queries to filter `OPEN`/`ACKNOWLEDGED` and `OPEN`/`ACCEPTED` in MongoDB before limiting (plus live freshness check), and ranked budget `attentionItems` by risk/status severity.
- **LOW `CL9-008`–`CL9-010`**: Fixed `service` + `search` `$and` combination in `anomaly.service.js`, added dedicated `15/15m` onboarding limiter + strict empty body schema in `dashboard.routes.js`, and mapped escaped Mongoose `CastError`/`ValidationError`/`11000` errors safely in `error-handler.js`.

### Deliverables and verification

- Added `scripts/load-test-local.mjs` (`npm run loadtest:local`) and 4 new docs: `docs/SECURITY.md`, `docs/TEST_REPORT.md`, `docs/PERFORMANCE_REPORT.md`, `docs/PRODUCTION_READINESS.md`. Updated `README.md`, `docs/API.md`, `docs/ARCHITECTURE.md`, `docs/CODE0_USAGE.md`, and `server/.env.example`.
- Verification: `58/58` unit tests, `66/66` integration tests, **two consecutive** `25/25` Playwright E2E runs (`102.01 s`, `102.07 s`), `lint` (0 warnings), `format:check` (0), `build` (1.42 s), `npm audit` (0 vulns), `0` CSP violations across 10 same-origin routes in Chromium, `400/400` local concurrent HTTP requests succeeded (`0` errors, `0` 429s), and full reachable Git history secret scan (`8` commits, `2,353,087` bytes) found `0` matches.
- Code0 disclosure: `0` genuine Code0 VS Code Extension sessions executed (documented honestly in `docs/CODE0_USAGE.md`).

## Phase 8 — 2026-12-21

### Scope and repository inspection

Started from clean committed Phase 7 `6fca14b`. Verified all 63/63 Phase 7 integration tests passed before changes. Inspected `DashboardPage.jsx`, `ControlRoomLayout.jsx`, `App.jsx`, `auth.spec.js` (to preserve all existing `/dashboard` heading/workspace/logout assertions untouched), and `getRecommendationsSummary`. Found and fixed one concrete correctness defect: `getRecommendationsSummary` did not verify live `CloudResource.observedAt` freshness when scheduled reevaluation had not yet executed. Implemented only Phase 8 (Executive Dashboard, Product Consolidation and UI Polish); Phases 9–10 were not started.

### Actual Stitch design generation

Reused project `12773561631562897055` and design system `assets/950d252d87484f0cb78b9589625be800` via `scripts/stitch.mjs` against the official Google Stitch remote MCP endpoint using the local environment-backed `STITCH_API_KEY` (never printed or committed). Generated and exported four integrated product screens under `docs/design/stitch-phase8/`:

- Executive Dashboard (`beb2478dd0524e4ca938fa71f86f9c2c`)
- Empty Workspace & First-Run Onboarding (`eab827f8da81465896d212aca1c9379e`)
- Integrated Navigation & Product Shell (`0d43e6d09b6d4ee8a43499d58fc36b05`)
- Mobile Executive Dashboard (`5ddf89c0508045ffa42342a73c99985e`)

### Implemented work

- Added `GET /api/dashboard/overview` and `POST /api/dashboard/onboarding/sample-budget` (`routes/dashboard.routes.js`, `controllers/dashboard.controller.js`, `services/dashboard.service.js`) reusing Phase 4–7 services in-process with bounded `Promise.allSettled` fault isolation, no internal HTTP calls, no duplicate metrics collection, and `no-store` caching.
- Fixed live evidence-freshness checking in `getRecommendationsSummary` (`server/src/services/optimization.service.js`) so stale/archived resources are excluded immediately and counted in `staleExcludedCount`.
- Moved `/dashboard` inside a grouped `ControlRoomLayout` shell (**Overview**, **Cost Intelligence**, **Governance**, **Investigations**, **Optimization**, **Insights**, **Configuration**) with active route styling, unread alert badge, responsive mobile drawer, and Sign out. Lazy-loaded `DashboardPage` in `App.jsx` to keep the initial bundle small (avoiding Vite's 500 kB chunk warning).
- Built the unified executive `DashboardPage` (4 principal KPIs, 30-day multi-cloud Recharts trend with missing-day gaps and dark-mode tooltip styling, provider/top-service breakdowns linked to Cost Explorer, budget health with overlap caveat, anomaly monitoring, resource optimization summary, and priority deterministic FinOps Advisor actions) plus resumable idempotent `DemoOnboarding`.
- Added `docs/DASHBOARD_INTEGRATION.md`, isolated benchmark `scripts/benchmark-dashboard.mjs` (`npm run benchmark:dashboard`), captured actual desktop/dark/onboarding/mobile screenshots under `docs/screenshots/`, and updated `README.md`, `docs/API.md`, `docs/ARCHITECTURE.md`, `docs/CODE0_USAGE.md`, and `docs/design/STITCH_USAGE.md`.

### Executed validation and measurements

| Check                                           | Actual outcome                                                                                            |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Unit/HTTP `npm test`                            | **54/54 passed**                                                                                          |
| Integration `npm run test:integration`          | **65/65 passed** (63 existing + 2 new dashboard/onboarding/isolation/freshness-fix tests)                 |
| Chromium `npm run test:e2e`                     | **25/25 passed** (24 existing + 1 new onboarding/executive dashboard/nav/dark/mobile/screenshot workflow) |
| Total automated tests                           | **144 passing tests** (141 preserved Phase 1–7 + 3 new Phase 8)                                           |
| Local benchmark (`npm run benchmark:dashboard`) | 3 accounts / 2,520 records / 18 resources / 1 budget: **92.42 ms median, 113.66 ms p95** (1 call vs 9)    |
| `npm run lint` / `format:check` / `build`       | Passed cleanly (0 ESLint warnings, no Vite chunk-size warnings after lazy-loading `DashboardPage`)        |
| `npm audit`                                     | `found 0 vulnerabilities`                                                                                 |

### Issues found and resolved

- Static import of `DashboardPage` pushed Vite's main bundle to 753 kB; switched to `lazy()` in `App.jsx` to restore clean code splitting.
- Initial E2E run surfaced two strict-mode selector collisions (`Browser Workspace` duplicated in sidebar footer + dashboard eyebrow, and `Loading resource inventory…` matching `getByRole('status')`). Changed dashboard eyebrow to `FinOps Control Room / Overview` (keeping `auth.spec.js` completely untouched) and narrowed the status locator in `optimization.spec.js`.
- Visual inspection of dark-mode dashboard screenshot prompted adding theme-variable `contentStyle` to the Recharts `<Tooltip>`.

### Boundaries and Code0 disclosure

No Code0 VS Code Extension session occurred during Phase 8. This remains an **outstanding mandatory assessment requirement** documented honestly in `docs/CODE0_USAGE.md`. Final security hardening (Phase 9) and deployment/submission prep (Phase 10) were not started.

## Phase 7 — 2026-12-21

### Scope and repository inspection

Started from clean committed Phase 6 `1aeb4b5`. Verified all 61/61 Phase 6 integration tests passed before modifying code, reviewed the test-only `TEST_AUTH_RATE_LIMIT_MAX` guard in `server/src/config/env.js`, and confirmed `synchronization.service.js` reevaluates up to 28 subsequent affected baseline dates on historical imports (within `AUTO_SCAN_DAYS = 30`). Implemented only Phase 7 (Cloud Resource Optimization and FinOps Advisor); Phases 8–10 were not started. All 134 prior tests remain intact.

### Actual Stitch design generation

Reused project `12773561631562897055` and design system `assets/950d252d87484f0cb78b9589625be800` via `scripts/stitch.mjs` against the official Google Stitch remote MCP endpoint using the local environment-backed `STITCH_API_KEY` (never printed or committed). Generated and exported four responsive screens under `docs/design/stitch-phase7/`:

- Resource Inventory Workspace (`0a0b18339f2f400b92230d9ee24224ff`)
- Resource Optimization Dashboard (`b0d42849ddf146d5be8b227c7d8eb0b1`)
- Recommendation Investigation and Detail (`3ddf1f784afa4397a5038ebf1def3e77`)
- Unified FinOps Advisor (`c55afbe3e16b4e02aed601d76efae021`)

### Implemented work

- Added `CloudResource`, `ResourceUtilization`, and `OptimizationRecommendation` Mongoose models initialized in `server/src/server.js`, with unique multi-tenant compound indexes.
- Added pure deterministic rule engine `server/src/utils/optimization.js` (`idle-compute-v1`, `compute-rightsizing-v1`, `unattached-storage-v1`) and `simulated-sku-catalog-v1` pricing estimates. Handles missing CPU/memory/network without zero-filling, 7-day freshness checks, non-separable compute costs (review-only), and mutually exclusive overlap precedence (idle over rightsizing; excluded alternatives never inflate totals).
- Added deterministic demo fixtures (`resource-demo.adapter.js`) covering 18 AWS/Azure/GCP resources across all 8 required scenarios without altering the existing 2,520 `CostRecord` billing rows, plus bounded JSON import (`POST /api/resources/import`).
- Implemented batched evaluation (`optimization.service.js`), idempotent atomic upserts preserving `originalEvidence` and user lifecycle decisions (`OPEN`, `ACCEPTED`, user-reported `APPLIED`, `DISMISSED`), recurrence flagging (`recurredAfterApplied`), and read-only deterministic `advisor.service.js` combining Phases 4–7 with strictly separated monetary impact types (no LLM/chatbot).
- Added 12 authenticated, workspace-scoped, `no-store` REST endpoints under `/api/resources`, `/api/recommendations`, and `/api/advisor` with strict Zod schemas, CSRF/Origin/JSON protection on mutations, and `15/min/user` manual evaluation limit.
- Built lazy-loaded React pages (`ResourcesPage`, `ResourceDetailPage`, `RecommendationsPage`, `RecommendationDetailPage`, `AdvisorPage`), `OptimizationUI.jsx`, `utils/optimization.js`, and sidebar links in `ControlRoomLayout.jsx`.
- Added `docs/OPTIMIZATION_METHODOLOGY.md`, isolated benchmark `scripts/benchmark-optimization.mjs` (`npm run benchmark:optimization`), and updated `README.md`, `docs/API.md`, `docs/ARCHITECTURE.md`, `docs/CODE0_USAGE.md`, and `docs/design/STITCH_USAGE.md`.

### Executed validation and measurements

| Check                                              | Actual outcome                                                                                                                                                                              |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit/HTTP `npm test`                               | **54/54 passed** (50 existing + 4 new optimization rule & overlap unit tests)                                                                                                               |
| Integration `npm run test:integration`             | **63/63 passed** (61 existing + 2 new end-to-end demo init/idempotency/overlap/lifecycle/advisor & import invalidation tests)                                                               |
| Chromium `npm run test:e2e`                        | **24/24 passed** (23 existing + 1 new resource init/recommendations/lifecycle/advisor/mobile workflow)                                                                                      |
| Total automated tests                              | **141 passing tests** (134 preserved Phase 1–6 + 7 new Phase 7)                                                                                                                             |
| Local benchmark (`npm run benchmark:optimization`) | 18 resources / 146 obs / 14 valid recs / \$972.00/mo: 124.36 ms median (10.73 agg, 0.79 rule, 108.67 persist), 130.8 ms p95; 90 / 730 / 70 / \$4,860.00/mo: 548.65 ms median, 568.19 ms p95 |
| `npm run lint` / `format:check` / `build`          | Passed cleanly (0 ESLint warnings, no Vite chunk-size warnings)                                                                                                                             |
| `npm audit`                                        | `found 0 vulnerabilities`                                                                                                                                                                   |

### Issues found and resolved

- ESLint Fast Refresh flagged label constants exported alongside components in `OptimizationUI.jsx`; moved constants cleanly into `client/src/utils/optimization.js`.
- Updated `scripts/export-stitch.mjs` to map Phase 7 Stitch titles.
- Formatted `docs/API.md` with Prettier after adding Phase 7 endpoints.

### Boundaries and Code0 disclosure

No Code0 VS Code Extension session occurred during Phase 7; four targeted manual review tasks are recorded honestly as pending in `docs/CODE0_USAGE.md`. No live cloud SDK mutations, external LLM calls, official live SKU pricing claims, or verified realized-savings claims were introduced.

## Phase 6 — 2026-12-21

### Scope and repository inspection

Started from clean committed Phase 5 `3fcb9fa`. Verified all 57/57 Phase 5 integration tests passed before modifying code. Inspected `demo.adapter.js` (confirming built-in repeatable `3.8x` and `2.6x` spikes exist naturally across AWS/Azure/GCP), `synchronization.service.js`, `demo-sync.job.js`, auth/CSRF/rate-limit middleware, Phase 4/5 analytics and budget services, and Stitch tooling. Implemented only Phase 6 (Statistical Cloud Cost Anomaly Detection); no Phase 7 recommendations, LLM advisor, or external notification integrations were started. All 120 prior Phase 1–5 tests remain preserved.

### Actual Stitch design generation

Reused project `12773561631562897055` and shared design system `assets/950d252d87484f0cb78b9589625be800` via `scripts/stitch.mjs` against the official Google Stitch remote MCP endpoint using the local environment-backed `STITCH_API_KEY` (never printed or committed). Generated and exported three responsive screens under `docs/design/stitch-phase6/`:

- Anomaly Detection Workspace (`e1574d0079884e7391afdb1e54cf8dfa`)
- Anomaly Investigation and Evidence (`765f9c577c2c4a15a773bb486b937906`)
- Anomaly Review and Resolution (`f321ae2572784fa1a35e6ef0b91e7da7`)

### Implemented work

- Added `Anomaly` Mongoose model (`server/src/models/anomaly.model.js`) initialized in `server/src/server.js`, with unique canonical identity `{ workspaceId, cloudAccountId, service, evaluatedDate }` and list/summary indexes.
- Added exact half-cent integer median/MAD engine `server/src/utils/anomaly.js` (`rolling-median-mad-v1`): 28-day lookback, 14 minimum observations, modified z-score threshold `3.5`, minimum `$10.00` excess, minimum `50%` relative increase when baseline > 0, deterministic zero-MAD fallback, null relative increase on zero baseline, monotonic monetary severity matrix (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`), and non-causal explanations.
- Implemented `anomaly-detection.service.js` and `anomaly.service.js`: single bounded MongoDB aggregation per scan (excluding incomplete current UTC day and future dates), regional/project/team/environment contribution analysis computed only for anomalies, atomic upsert deduplication preserving `originalEvidence` and user lifecycle status (`OPEN`, `ACKNOWLEDGED`, `RESOLVED`, `DISMISSED`), invalidation tracking (`latestDetectionValid`, `latestOutcome`) without auto-reopening resolved records, and single-flight workspace lock (`409 EVALUATION_BUSY`).
- Integrated non-fatal post-commit anomaly detection in `synchronization.service.js` (bounded automatic scan of affected completed dates, up to 30 days) and previous-UTC-day rollover detection in `demo-sync.job.js` (using `ObjectId` map so aggregations match accurately).
- Added 6 authenticated, workspace-scoped, `no-store` REST endpoints under `/api/anomalies` with strict Zod validation, CSRF/Origin/JSON protection on mutations, and `10/min/user` manual evaluation limit.
- Built lazy-loaded React pages (`AnomaliesPage`, `AnomalyDetailPage`), reusable badges (`AnomalyUI.jsx`), and sidebar link in `ControlRoomLayout.jsx`. Investigation page includes Recharts actual-vs-median chart with explicit gaps for missing dates, contribution tables labeled as observed associations, lifecycle actions with notes, and URL-synced Cost Explorer deep links.
- Added `docs/ANOMALY_METHODOLOGY.md`, isolated benchmark `scripts/benchmark-anomalies.mjs` (`npm run benchmark:anomalies`), and updated `README.md`, `docs/API.md`, `docs/ARCHITECTURE.md`, `docs/CODE0_USAGE.md`, and `docs/design/STITCH_USAGE.md`.

### Executed validation and measurements

| Check                                           | Actual outcome                                                                                                                                                            |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit/HTTP `npm test`                            | **50/50 passed** (41 existing + 9 new anomaly unit/math/severity/boundary tests)                                                                                          |
| Integration `npm run test:integration`          | **61/61 passed** (57 existing + 4 new anomaly detection, demo spike, backfill, and security tests); `auth.integration.js` also re-verified after `env.js` edit            |
| Chromium `npm run test:e2e`                     | **23/23 passed** (22 existing + 1 new anomaly investigation/acknowledge/resolve/filter/Cost Explorer/mobile workflow)                                                     |
| Total automated tests                           | **134 passing tests** (120 preserved Phase 1–5 + 14 new Phase 6)                                                                                                          |
| Local benchmark (`npm run benchmark:anomalies`) | 2,520 records / 3 accounts / 14 series / 6 anomalies: 174.87 ms median (20.92 ms agg), 219.56 ms p95; 25,200 / 30 / 140 / 60 anomalies: 1671.72 ms median, 1709.59 ms p95 |
| `npm run lint` / `format:check` / `build`       | Passed cleanly (0 ESLint warnings, no Vite chunk-size warnings)                                                                                                           |
| `npm audit`                                     | `found 0 vulnerabilities`                                                                                                                                                 |

### Issues found and resolved

- Caught string vs `ObjectId` casting in `demo-sync.job.js` (switched `touchedWorkspaces` from `Set<string>` to `Map<string, ObjectId>`) and in `anomaly.service.js` `buildFilter` (`cloudAccountId` cast to `ObjectId` for `Anomaly.aggregate`).
- Deduplicated a repeated Phase 5 block in `docs/API.md`.
- The expanded 23-test Playwright suite hit the shared `/auth` 100-request/15-min IP rate limit on test #18. Added a test-only `TEST_AUTH_RATE_LIMIT_MAX` option honored **strictly** when `NODE_ENV === 'test'` in `server/src/config/env.js` and set it to `500` in `server/tests/fixtures/start-server.js`; production and development limits remain unchanged at `100` general / `20` credentials.
- Updated `scripts/export-stitch.mjs` to map Phase 6 Stitch titles.

### Boundaries and Code0 disclosure

No Code0 VS Code Extension session was invoked during Phase 6; pending Code0 review tasks are documented honestly in `docs/CODE0_USAGE.md`. No LLM integrations, resource optimization recommendations, external email/Slack alerts, or validated precision/recall claims were added.

## Phase 5 — 2026-12-21

### Scope and repository inspection

Started from clean committed Phase 4 `0333c05`. Inspected repository layout, Mongoose schemas (`CloudAccount`, `CostRecord`, `SyncLog`, `User`, `Workspace`), auth/CSRF/workspace middleware, billing synchronization and demo scheduler workflows, Phase 4 analytics/forecast services, date/money utilities, React Control Room layout/tokens, and Stitch tooling. Implemented only Phase 5 (Budget Management and Intelligent Alerts); Phase 6 anomaly detection and later phases were not started. All 108 original Phase 1–4 tests remain untouched.

### Actual Stitch design generation

Reused project `12773561631562897055` and shared design system `assets/950d252d87484f0cb78b9589625be800` via `scripts/stitch.mjs` against the official Google Stitch remote MCP endpoint using the local environment-backed `STITCH_API_KEY` (never printed or committed). Generated and exported four responsive screens under `docs/design/stitch-phase5/` (`request.json`, `manifest.json`, HTML and PNGs):

- Budget Management Workspace (`984d92e663ad4fce8999c6c4caf739c7`)
- Budget Alert Center (`164b80cd97a64a7eb6dbc9644346851a`)
- Budget Detail & History (`a75eae9f4e7d45e1875409ad4ea1998a`)
- Create / Edit Budget (`1e852da2b3584a399d2dc52591f0961d`)

### Implemented work

- Added `Budget`, `BudgetPeriod`, and `BudgetAlert` Mongoose models initialized in `server/src/server.js`, with unique historical-period (`workspaceId + budgetId + periodKey`) and atomic alert-deduplication (`workspaceId + budgetId + periodKey + thresholdBasisPoints`) compound indexes.
- Added strict Zod validators (`budget.validator.js`) and exact BigInt integer utilities (`utils/budget.js`) for recurring UTC calendar-month USD budgets, unique thresholds (`1–10` values in basis points, default `[5000, 8000, 10000]`), scope checks (no MongoDB operators, no conflicting tag/`*Missing` pairs), status rules (`NO_DATA`, `ON_TRACK`, `WARNING`, `REACHED`, `EXCEEDED`), and separate `forecastRisk`.
- Implemented batched evaluation (`budget-evaluation.service.js`, 20 budgets per MongoDB `$facet` batch) reusing Phase 4's `observationDays` and `forecastFromObservations`, historical period sealing on monthly rollover, concurrency-safe idempotent alert upserts, and non-fatal post-commit hook in `synchronization.service.js`.
- Added 11 authenticated, workspace-scoped, `no-store` REST endpoints under `/api/budgets` and `/api/budget-alerts` with CSRF protection on all mutations, dedicated manual-evaluate rate limiting (15/min/user), and shared-workspace read-state semantics.
- Built lazy-loaded React pages (`BudgetsPage`, `BudgetFormPage`, `BudgetDetailPage`, `BudgetAlertsPage`), reusable progress/badge primitives (`BudgetUI.jsx`), and Control Room sidebar integration with unread badge polling (30s, paused when tab hidden). Preserved overlapping-budget disclaimers, light/dark toggle, accessible labels, and Cost Explorer deep links.
- Added `docs/BUDGET_METHODOLOGY.md`, updated `README.md`, `docs/API.md`, `docs/ARCHITECTURE.md`, `docs/CODE0_USAGE.md` (documenting pending manual Code0 review tasks), and `docs/design/STITCH_USAGE.md`. Added isolated benchmark `scripts/benchmark-budgets.mjs` (`npm run benchmark:budgets`).

### Executed validation and measurements

| Check                                         | Actual outcome                                                                                                               |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Unit/HTTP `npm test`                          | 41 passed: 34 existing + 7 new budget unit/validation tests                                                                  |
| Integration (`budget.integration.js`)         | 4/4 passed; earlier full run passed 55/57 and surfaced 2 issues fixed below (53 existing passed unchanged)                   |
| Chromium `npm run test:e2e`                   | 22 passed: 21 existing + 1 end-to-end budget/alert/detail/archive/mobile workflow                                            |
| Total automated tests                         | **120 passing tests** (108 preserved Phase 1–4 + 12 new Phase 5)                                                             |
| Local benchmark (`npm run benchmark:budgets`) | 2,520 records / 3 accounts / 10 budgets: 279.07 ms median, 311.4 ms p95; 25,200 / 30 / 25: 1276.43 ms median, 1368.68 ms p95 |
| `npm run lint` / `format:check` / `build`     | Passed cleanly (0 ESLint warnings, no Vite chunk-size warnings)                                                              |
| `npm audit`                                   | `found 0 vulnerabilities`                                                                                                    |

### Issues found and resolved

- Integration tests caught `DELETE /api/budgets/:id` returning `415` because the existing CSRF middleware requires `Content-Type: application/json` on mutations. Updated `budgetApi.archive` to send `body: '{}'` (matching `billingApi.archive`) and updated the integration test call.
- Integration tests caught Mongoose rejecting the aggregation-pipeline array update in `markAlertRead` (`500`). Replaced it with an atomic conditional `findOneAndUpdate({ readAt: null }, { $set: { readAt, readBy } })` followed by a fallback read for idempotency and 404 safety.
- Updated `scripts/export-stitch.mjs` to match the generated `Create / Edit Budget` and `Budget Detail & History` titles.

### Boundaries and Code0 disclosure

No Code0 VS Code Extension session was executed during Phase 5; pending Code0 review tasks are recorded honestly in `docs/CODE0_USAGE.md`. External email/Slack alerts, non-monthly periods, multi-currency budgets, and Phase 6 anomaly detection remain out of scope.

## Phase 4 — 2026-12-21

### Scope and repository inspection

Started from clean committed Phase 3 `38eb1a0`. Inspected the existing monorepo scripts/dependencies, authentication/CSRF/session middleware, owner workspace model, CostRecord/CloudAccount indexes and normalized billing identity, provider adapters, API/error conventions, abortable frontend query hook, Control Room components/tokens, Stitch exports and existing unit/integration/Chromium tests. Implemented only cloud cost analytics and deterministic forecasting; Phase 5 was not started. Existing test files were preserved.

### Implemented work

- Dedicated analytics controller/router/strict validator, UTC range and integer financial utilities, aggregation/calculation/forecast/export services. Existing CostRecord remains the only financial source; no new collection or index migration.
- Eight authenticated GET endpoints: summary, trends, breakdown, comparison, forecast, heatmap, export and consolidated explorer. Queries scope the server-resolved workspace and authorized accounts, validate all filters, retain archived history by default, limit cardinality/date/page/export sizes and apply per-user rate limiting/no-store responses.
- Equal-duration adjacent comparisons, observed-day averages, peak days, contributing dimensions and MTD; dense daily coverage, UTC daily/Monday-weekly/monthly provider/service series and observed cumulative totals; seven dimensions, Unallocated, Top-N/Other, exact reconciliation and sorted/paginated ledger; provider/service variance bridges and increases/decreases.
- Coverage-gated versioned seven-day run-rate forecasting with correct month/leap-year arithmetic, explicit partial-today policy, missing-data reasons, rational final-cent rounding, method/window/generatedAt and limitations. No LLM financial arithmetic, fabricated intervals or accuracy claims.
- Bounded filtered CSV breakdown/detail exports, integer/decimal USD columns, existing formula-injection protection, no unnecessary internal IDs and standardized JSON export failures.
- Actual Stitch-generated Cost Explorer, Investigation and Forecast screens exported as original HTML/PNG with request/manifest provenance. React uses reusable controls/chart components, URL filters, abortable requests, drilldown, share/export, light/dark compatibility, loading/empty/error feedback and responsive navigation/layouts. All displayed amounts come from backend analytics.
- README, architecture, API and Stitch usage updated; added ANALYTICS_METHODOLOGY with independent examples, assumptions, bounds and measured performance. Added an isolated benchmark script/root command. Integration files now execute sequentially to limit simultaneous temporary MongoDB storage.

### Executed validation and measurements

| Check                                                                                                     | Actual outcome                                                                                                                                                                                                                            |
| --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit/HTTP `npm test`                                                                                      | 34 passed: original 24 plus 10 analytics tests                                                                                                                                                                                            |
| Integration `node --test --test-concurrency=1 server/tests/*.integration.js` (root script now equivalent) | 53 passed: original 39 plus 14 analytics tests; real temporary MongoDB/replica sets                                                                                                                                                       |
| Chromium `npm run test:e2e`                                                                               | 21 passed: original 19 plus 2 analytics workflows, actual server/Vite/MongoDB                                                                                                                                                             |
| Local benchmark                                                                                           | 2520 records/3 accounts: 98.62 ms median, 111.29 ms nearest-rank p95; 63000 records/75 accounts: 2445.73 ms median, 2830.64 ms p95. One warmup plus five samples, all explorer facets/last90; full environment and samples in methodology |
| Execution plans                                                                                           | Both used existing workspace/account/date IXSCANs; 2520/63000 documents examined and 3113/77849 keys examined; no speculative index added                                                                                                 |
| Dependency audit                                                                                          | Final retry reported `found 0 vulnerabilities`; earlier attempts failed before TLS establishment and were not treated as clean audits                                                                                                     |

`npm run lint`, `npm run format:check` and `npm run build` passed; the final build completed without a chunk-size warning. `npm ci --ignore-scripts --dry-run` and staged whitespace checks passed. Original Phase 1–3 test files remain unchanged. All 41 staged files were checked against configured authentication/Stitch secrets, a credential-bearing configured MongoDB URI, private-key/token patterns and non-template environment paths; no matches were found.

The benchmark used isolated temporary generated data, not a user database, and wrote its actual report to ignored `.cache/analytics-benchmark.json`. Timing is local service latency including account lookup/calculation, not a production load test. Chromium screenshots of dark investigation, forecast and mobile analytics were inspected against actual Stitch PNGs. Both backend and frontend were started by the real browser fixture; no deployment or remote CI result is claimed.

### Issues found and resolved

- Integration checks caught attachment headers being set before a rejected export finished. Export generation now succeeds before CSV headers are assigned, preserving standard JSON errors on size/validation failures.
- Initial browser selectors revealed ambiguous wrapped select labels. Analytics selects now have explicit accessible names. No failed assertion is swallowed and no existing test was weakened.
- Parallel temporary MongoDB instances exhausted free space on the machine's system temporary drive and rejected index creation. Re-ran on an existing workspace-drive temporary directory with sequential integration files: all 53 passed. Root integration orchestration now bounds concurrent database use. No production disk checks were disabled and no user data was removed.
- Dependency auditing initially encountered a TLS connection failure; a later normal-registry retry succeeded with zero reported vulnerabilities. TLS validation was not disabled.
- Visual review improved dark-mode chart-axis/link contrast, pale treemap/heatmap text and explicit partial-day/coverage copy. All financial geometry remains driven by the response.
- Generated temporary test-cache code is excluded from lint/format checks alongside other artifacts; application-source lint rules remain unchanged. Grouped React rows use category identities instead of display names so identically named accounts remain distinct.

### Boundaries

USD only, append-only source ledger, no billing-completeness watermark, no live provider data, no statistical forecast guarantees. Coverage is record presence and cannot certify an entire filtered account that has never produced matching observations. Missing data remains explicit. Query/export bounds require narrower filters for very large workspaces; aggregation latency scales with matching data. Rate limiting is process-local, and five benchmark samples do not establish a production SLO. No caching/preaggregation, budget/anomaly/optimization work or Code0 extension activity was added. The generated designs were accepted as implementation references under the delegated design task; no separate user visual approval is fabricated.

## Phase 1 — 2026-12-21

### Objective

Create the CloudLedger MERN foundation only. The workspace initially contained no project files or Git repository.

### Implemented

- npm workspace monorepo, modular Express and React directories, shared linting and formatting.
- Environment validation and templates; MongoDB connection lifecycle with sanitized failures.
- Helmet, exact-origin CORS, bounded JSON, path-only HTTP logs, standard API envelopes and centralized errors.
- Health liveness endpoint and real browser connectivity status.
- React Router shell, Tailwind Vite integration, Lucide icons, reserved architecture directories; Recharts installed for future use.
- HTTP/configuration tests, ephemeral real MongoDB integration tests, browser checks and GitHub Actions configuration.
- Proposed domain model, workflows and future API documentation, with explicit Phase 1 boundaries.
- Honest Code0 usage disclosure; no Code0 usage or deployment claimed.

### Verification

Executed locally on Windows with Node 26.4.0 and npm 11.17.0:

| Check                               | Result                                                                                                                                      |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm test`                          | 6/6 passed: health envelope, security headers, CORS, 404, malformed/oversized JSON and configuration validation.                            |
| `npm run test:integration`          | 2/2 passed: real MongoDB connect/write/read/disconnect and sanitized connection failure.                                                    |
| `npm run test:e2e`                  | 4/4 passed in 9.2 seconds: live frontend/API/database connection, unknown route recovery, API outage state and mobile overflow check.       |
| `npm run lint`                      | Passed with zero warnings after final code changes.                                                                                         |
| `npm run format:check`              | Passed.                                                                                                                                     |
| `npm run build`                     | Passed; Vite generated `client/dist`.                                                                                                       |
| `npm run check`                     | Passed: lint, formatting, HTTP tests and production build. Later test-fixture changes were separately linted, formatted and browser-tested. |
| `npm ls --depth=0`                  | Passed; all workspace dependencies resolved.                                                                                                |
| Dependency audits                   | Installation audit and `npm audit --omit=dev` each reported zero vulnerabilities at execution time.                                         |
| `npm ci --ignore-scripts --dry-run` | Passed; manifest/lockfile consistency check.                                                                                                |
| Secret exclusions                   | `git check-ignore` confirms both local `.env` files, dependencies and generated build are ignored.                                          |

The browser suite starts the actual Express process entrypoint and a Vite development server against a real, temporary MongoDB 8.3.16 process. These services shut down after the suite. No local persistent or Atlas database was supplied or accessed. Node 24 is the recommended LTS target and configured CI runtime; remote CI has not run.

### Issues resolved during verification

- Updated ESLint from an npm-deprecated release to the supported major 10 after confirming plugin peer compatibility.
- Fixed browser globals in lint configuration.
- The MongoDB package postinstall download was very slow. Switched to `mongodb-memory-server-core`, so ordinary installs do not download MongoDB; tests download on demand. For this run, fetched the official archive with curl into the ignored cache; the test library verified and extracted it. The initial interrupted install was replaced by a successful install.
- Re-ran Chromium dependency installation after package installation completed; browser installation succeeded.
- The default Vite port 5173 was occupied by a pre-existing process. Isolated browser checks use ports 15000/15173 and leave unrelated processes alone.
- Playwright's shell-based Windows web-server cleanup hung after all assertions passed. Replaced it with a test setup function that manages Vite directly, starts the actual Node server process, and explicitly closes both plus MongoDB. The final browser suite exited successfully with code 0.

### Repository status

Initialized local Git on branch `main`. Phase 1 source, templates, lockfile, tests, CI configuration and documentation are included in the first foundation commit. Local `.env` files contain only development template values and remain ignored. No GitHub remote was provided; no push or remote CI/deployment result is claimed.

### Limitations and pending decisions

- No business models, authentication, provider access, cost data, or dashboard; these belong to later phases.
- Application startup requires a separately available MongoDB deployment. Test-only MongoDB is ephemeral and is never a fallback for application startup.
- GitHub remote is not supplied; remote publication, CI execution and deployment are not claimed.
- Phase 2 requirements, identity/tenant rules, currency conventions, cloud providers and billing ingestion method need confirmation.

## Phase 2 — 2026-12-21

### Scope and design authorization

Inspected the committed Phase 1 repository, README, architecture, tests and existing app shell before implementation. The initial working tree was clean at `349350a`. No Stitch exports were present. After being asked for the approved design location, the user confirmed that no design existed, requested MCP setup and delegated design creation.

Configured Google Stitch MCP using an environment-backed header, verified initialization with HTTP 200, created a private CloudLedger project and generated both authentication screens plus a shared design system. Exported the real HTML/PNG/design-system artifacts and exact prompt under `docs/design/stitch`. The user-level and project-local Codex configuration reference an environment variable only. See `docs/design/STITCH_USAGE.md` for real project/screen IDs. The supplied API credential was stored only in the local user environment; rotation was recommended because it had been posted in chat. No rotation is claimed.

### Implemented

- User and Workspace schemas with a unique normalized email and a single-owner workspace relationship; AuthSession persists immediate revocation and expiry.
- Atomic transaction creates the user, workspace and session. MongoDB replica-set/Atlas deployment is required. Index initialization happens before listening; initialization failures are sanitized and startup failures close the database connection.
- bcrypt cost 12; strict Zod input validation; bounded names, email and 12-character/72-byte password policy; duplicate-email conflict handling including concurrent requests.
- JWT HTTP-only cookies with pinned verification algorithm/issuer/audience/expiry; host-only, SameSite Lax, Secure and host prefixes in production.
- Signed double-submit CSRF through `csrf-csrf`, bound to the JWT or a random pre-login visitor cookie; exact Origin and JSON checks; rotation after authentication.
- Registration, login, logout, current-user and current-workspace endpoints, plus documented `GET /api/auth/csrf` bootstrap.
- Reusable authentication and workspace authorization middleware; persisted user relationship and owner filter determine scope, independent of frontend IDs.
- IP rate limits, no-store auth responses, sanitized failures and allowlisted response DTOs. No password hash or raw JWT returned in API JSON.
- Stitch-based reusable auth layout/fields/brand, locally bundled Inter, Tailwind tokens, responsive login/registration and password visibility controls.
- Auth context, protected and guest route boundaries, refresh restoration, real loading/validation/network/conflict/rate-limit behavior, CSRF refresh/retry and logout.
- Protected dashboard shell only. Public Phase 1 overview/health behavior and the original Phase 1 tests were retained.
- Local environment setup script that generates random secrets without overwriting nonempty values or printing secrets; templates, README, architecture, Code0 disclosure and CI workflow updated.

### Verification performed

Local environment: Windows, Node 26.4.0, npm 11.17.0. Node 24 LTS remains the documented target and CI configuration; remote CI was not run.

| Check                               | Actual result                                                                                                                                                                                               |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm test`                          | 11/11 passed: 5 new validation/configuration tests and all 6 original Phase 1 HTTP/configuration tests.                                                                                                     |
| `npm run test:integration`          | 18/18 passed: 16 authentication/security/persistence cases and both original Phase 1 database checks.                                                                                                       |
| `npm run test:e2e`                  | 13/13 passed; final run completed in 24.1 seconds with successful teardown. Includes 9 auth cases plus all 4 unchanged Phase 1 browser tests.                                                               |
| `npm run lint`                      | Passed with zero warnings after final source changes.                                                                                                                                                       |
| `npm run format:check`              | Passed as part of `npm run check`; final log formatting checked separately.                                                                                                                                 |
| `npm run build`                     | Passed; compiled CSS/JS and bundled Inter assets generated in ignored `client/dist`.                                                                                                                        |
| `npm run check`                     | Passed: lint, formatting, unit/HTTP tests and production build. Startup cleanup changes were subsequently linted and checked through the actual entrypoint in browser tests.                                |
| `npm audit`                         | Zero reported vulnerabilities.                                                                                                                                                                              |
| `npm ci --ignore-scripts --dry-run` | Passed; workspace manifests and lockfile consistent.                                                                                                                                                        |
| `npm run setup:env`                 | Ran successfully; ignored local files created/updated and secret values suppressed.                                                                                                                         |
| Stitch MCP                          | Initialize HTTP 200, actual project creation/generation/export, and `codex mcp get stitch` confirmed enabled streamable HTTP with environment header.                                                       |
| Visual review                       | Viewed exported Stitch login and actual desktop login/mobile registration screenshots. Layout/palette/type hierarchy and mobile overflow reviewed; no pixel-perfect or separate user visual approval claim. |

Coverage includes successful/duplicate/concurrent registration, invalid input, correct/incorrect login, unauthenticated endpoints, valid/expired JWTs and persisted sessions, logout replay rejection, foreign workspace IDs and inconsistent ownership rejection, database reconnect persistence, missing/invalid/cross-session CSRF and origin rejection, token rotation, rate limiting and safe cookie/DTO policy. Browser checks cover end-to-end auth and refresh, duplicate/invalid/network errors, pending submission, 429 display, protected-session error recovery, CSRF retry, storage exclusions and mobile layout.

All database/browser tests used real ephemeral MongoDB processes with random test secrets. Authentication tests use a temporary replica set; no real cloud account or production database was accessed. Test services were closed after verification. Browser screenshots remain in ignored `test-results/`.

### Issues resolved

- React Hooks lint identified synchronous state updates through the restoration helper. Session loading now starts from initial state, network results update through callbacks, and retries explicitly set loading.
- Added Node globals for `.mjs` tooling scripts.
- The initial Supertest helper constructed POST requests before CSRF bootstrap had saved its cookies. Awaiting bootstrap before constructing the POST fixed the test harness; no CSRF protection was removed or bypassed.
- Replaced the generated reference's unsupported IAM/privacy claims with accurate application copy.
- Kept existing unrelated port 5173 usage undisturbed; browser tests use isolated ports 15000 and 15173.

### Boundaries and known limitations

No Phase 3 work, deployment, GitHub push or remote CI result is claimed. No Code0 extension activity occurred. This phase has one private owner/workspace per user, fixed-expiry sessions without refresh, and no email verification, recovery or MFA. Rate limiting uses an in-process store; multi-instance deployment requires a shared store and deliberate trusted-proxy settings. Production cookies require HTTPS and same-site hosting. Normal development still requires a separately available replica-set/Atlas MongoDB URI; test MongoDB is not a fallback for `npm start`.

### Git

Changes are prepared for the meaningful commit `feat: add secure workspace authentication and Stitch auth screens`. Environment files, temporary responses, binary caches and browser artifacts are excluded. The commit hash and final working-tree status are reported in the completion message. No remote is configured.

## Phase 3 — 2026-12-21

### Scope and repository inspection

Started from the clean Phase 2 commit `9e9e9bb`. Inspected README, architecture, dependency/workspace configuration, Mongoose models, API envelopes, cookie/CSRF/workspace middleware, test fixtures, existing auth pages and Stitch tokens/exports. Preserved all original Phase 1/2 test files; only the browser server fixture gained explicit disabled demo-scheduler settings. Phase 4 was not started.

### Actual design work

Used the configured Google Stitch remote MCP and existing project/design-system asset to generate four high-fidelity screens in one successful request: Cloud Accounts, Add Cloud Account, Billing Import and Synchronization History. Downloaded actual HTML/PNG assets; the exact request and manifest are archived under `docs/design/stitch-phase3/`. Reviewed all four source screenshots and the implemented desktop account/mobile import screenshots. Reused the slate/teal/Inter identity, restrained tables and asymmetric activity layout. Runtime controls perform real API operations; source-only simulation/state toggles and fake live-provider claims were excluded. See `docs/design/STITCH_USAGE.md` for actual IDs and provenance. No Code0 extension was used.

### Implemented

- CloudAccount, CostRecord and SyncLog models, timestamp fields and workspace-scoped compound indexes. Default demo account keys are uniquely indexed; custom source accounts remain independent.
- Account creation/list/detail/rename/archive and source validation. Archival retains account, expenditure and synchronization history, and blocks new writes.
- Integer-minor-unit USD normalization with exact decimal parsing, date validation, overflow checks and fixed-length source identities from canonical daily tuples.
- Provider-aware demo/CSV adapter interfaces, separate parsing/generation, account orchestration and synchronization services.
- Deterministic 90-day demo data with all required provider services, two regions/provider, stable resource IDs, project/environment/team tags, weekend patterns, regional differences, absolute-date growth, bounded seeded jitter and predefined substantial cost spikes.
- Explicit three-provider demo initialization with per-provider outcomes, repeat safety and no restoration of archived sources.
- Bounded JSON-transport CSV uploads parsed by maintained csv-parse: header/content/type/size/row/date/provider/currency/amount checks, preview, all row errors, identical-row skipping and conflicting-row rejection. Confirmation reparses/revalidates and rechecks duplicates transactionally.
- Fenced five-minute database synchronization leases, immediate overlap rejection, transactional financial writes and final success state, safe failure history, structured logs and expiry/takeover protection.
- Opt-in node-cron UTC demo scheduling with noOverlap, eligible-account cursor, shared manual/scheduled service and no scheduler initialization in tests.
- Every requested API endpoint plus workspace-wide `GET /api/sync-logs`, bounded pagination/search/provider/source/status/date filters, safe DTOs, existing auth/CSRF controls and per-user mutation limits.
- Stitch-based responsive control-room pages, provider badges, account actions, confirmations, activity/history filters, direct account detail and stored-record explorer, drag/drop CSV import, authenticated template/sample downloads, actual progress/error/empty/completion states, backend-sourced expenditure and daily graph.
- Route-level lazy loading keeps Recharts out of initial auth/public bundles. Local templates, static CSV examples, README, architecture, full API documentation, development and design logs updated.

### Demo generation statistics verified

| Provider | Services                                                            | Regions                   | Records/day | Initial 90-day records |
| -------- | ------------------------------------------------------------------- | ------------------------- | ----------- | ---------------------- |
| AWS      | EC2, S3, RDS, Lambda, EBS, CloudFront                               | us-east-1, eu-west-1      | 12          | 1,080                  |
| Azure    | Virtual Machines, Blob Storage, Azure SQL Database, Azure Functions | eastus, westeurope        | 8           | 720                    |
| GCP      | Compute Engine, Cloud Storage, BigQuery, Cloud Run                  | us-central1, europe-west1 | 8           | 720                    |
| Total    | 14 services                                                         | 2/provider                | 28          | 2,520                  |

The inclusive window ends on the current UTC date. Seeded unit checks reproduce values exactly, including across shifted rolling windows. Integration and browser runs verify 2,520 initial rows, zero same-day re-inserts, and exact account totals from persisted billing. Daily additions retain older history. No live cloud expenditure or provider connectivity is claimed.

### Verification executed

Windows, Node 26.4.0, npm 11.17.0; Node 24 remains the documented LTS/CI target. Tests use temporary MongoDB/replica-set processes, random test-only auth secrets and Chromium against the actual server entrypoint and Vite. No production MongoDB or cloud subscription was used.

| Command/check                       | Actual result                                                                                                                                                                                                                                                                                |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm test`                          | 24/24 passed: 13 new billing normalization/generator/CSV/scheduler checks plus all 11 existing unit/HTTP tests.                                                                                                                                                                              |
| `npm run test:integration`          | 39/39 passed; final run 16.2 seconds. Includes 21 new billing/lease/persistence/isolation cases plus all 18 original integration cases.                                                                                                                                                      |
| `npm run test:e2e`                  | 19/19 passed; final run 54.1 seconds and exited successfully with test services cleaned up. Includes 6 new billing workflows plus all 13 original browser tests.                                                                                                                             |
| Total                               | 82 passing tests; all original 42 regressions retained unchanged.                                                                                                                                                                                                                            |
| `npm run lint`                      | Passed with zero warnings.                                                                                                                                                                                                                                                                   |
| `npm run format:check`              | Passed; raw Stitch exports intentionally excluded.                                                                                                                                                                                                                                           |
| `npm run build`                     | Passed, including bundled fonts and lazy chart/page chunks; no oversized-chunk warning in the final build.                                                                                                                                                                                   |
| `npm audit`                         | Zero reported vulnerabilities across dependencies/dev dependencies.                                                                                                                                                                                                                          |
| `npm ci --ignore-scripts --dry-run` | Passed; manifests and lockfile consistent.                                                                                                                                                                                                                                                   |
| `npm ls --depth=0`                  | Passed; csv-parse 7.0.3 and node-cron 4.6.0 installed alongside the existing stack.                                                                                                                                                                                                          |
| Source regression review            | Git diff confirms original health, auth, database and browser test files unchanged.                                                                                                                                                                                                          |
| Security review                     | Scoped IDs/queries, strict inputs, exact cents, CSV byte/record limits, CSRF, mutation limits, escaped searches/exports, no-cost-overwrite transactions and lease fencing reviewed; environment/cache/build/test artifacts remain ignored. Staged local-secret scan performed before commit. |

Coverage exercises cross-workspace account/import/record/log denial, no unauthenticated downloads, correct totals/precision, valid and malformed CSV, in-file/database duplicates and conflicts, changed files after preview, races between preview/confirmation, oversized uploads, safe errors, failure cleanup, concurrent lease rejection, stale-worker takeover fencing, archive retention, repeated initialization, scheduled source eligibility and persistence across reconnect. Browser tests additionally exercise account create/edit/archive, actual demo totals, CSV preview/confirmation/repeat skipping, row errors, downloads/network retry and mobile navigation/overflow.

### Issues found and resolved

- Explicit control-character validation replaced regexes flagged by ESLint; no lint rule was globally weakened. Shared filter constants moved out of the component module for Fast Refresh compatibility.
- Corrected export labels after Stitch returned screens in a different order; exporter now maps the actual titles.
- Initial browser failures were selector mismatches: the form label includes its step number and multiple independent status regions are valid. Selectors now use the actual accessible name and scoped feedback text. Runtime validation/protection was retained.
- Recharts initially enlarged the initial bundle beyond Vite's advisory threshold. Lazy route splitting resolved the warning while preserving actual billing visualization.
- Security review found that long escaped valid dimensions could exceed a raw JSON identity's schema bound. Switched source keys to fixed-length standard-library digests and added a long-dimension regression test.
- Loading totals now show a placeholder until an authoritative response exists. Provider-specific samples use corresponding provider regions. Direct target-account lookup supports links beyond the first selector page.

### Boundaries and limitations

USD only; no conversion or credits. CSV rows must already be daily aggregates, with 256 KiB / 1,000-row / 50-preview-row bounds. Dedupe is within an account; importing a report into a second account represents a separate source and must be avoided if it duplicates real billing. Existing differing costs require a later explicit correction workflow rather than overwrite. No live cloud credentials/connectors are implemented.

Scheduling is in-process and opt-in. Prefer one designated scheduler process; per-account database leases protect writes across instances but do not elect a global cron leader. Jobs exceeding five minutes fail the lease fence. A crash can leave stale RUNNING status until a later operation reclaims the expired lease. There is no durable queue, heartbeat or historical backfill beyond the rolling 90-day generator. Normal startup/imports require the existing replica-set/Atlas deployment. Existing single-owner workspaces and process-local rate stores remain limitations.

Phase 3 has not been deployed or pushed as part of this implementation. No remote CI or Code0 usage is claimed. The configured GitHub remote from the prior push remains available. Changes are committed locally with a meaningful Phase 3 message; the actual commit hash and clean-tree status are reported in the completion response.
