# CloudLedger

Cloud FinOps & Cost Optimization Platform for the Software Developer Internship assessment. **Phase 9: comprehensive testing, security hardening, and production readiness.** All modules from Phases 1–8 are hardened with tightened CSP/security headers, validated reverse-proxy and same-origin SPA serving options, DB-gated readiness probing, atomic onboarding budget deduplication, live Advisor stale-evidence checks, strict UTC calendar-date validation, and full regression/load/secret verification. Final public deployment remains Phase 10.

## Prerequisites and local setup

- Node.js 24 LTS recommended (`.nvmrc`), npm 11+, Git.
- MongoDB Atlas or a MongoDB replica set. Registration creates the user, workspace and session in one transaction; a standalone MongoDB instance does not support this operation.

```powershell
npm ci
npm run setup:env
```

The setup script creates ignored `client/.env` and `server/.env` files if needed and generates two independent random authentication secrets. It preserves existing nonempty secrets and never prints their values. Set `MONGODB_URI` in `server/.env` to your replica-set or Atlas URI. The template assumes a local replica set named `rs0`.

For a local installation, start MongoDB with `mongod --replSet rs0 --bind_ip 127.0.0.1 --dbpath <existing-local-data-directory>`, then run `mongosh --eval "rs.initiate()"` once. Alternatively, use Atlas with appropriate network access. Do not commit connection credentials.

```sh
npm run dev
```

- Public overview: <http://localhost:5173>
- Login: <http://localhost:5173/login>
- Registration: <http://localhost:5173/register>
- Protected shell: <http://localhost:5173/dashboard>
- API health: <http://localhost:5000/api/health>

`npm run dev:client` and `npm run dev:server` start each workspace independently. Ctrl+C stops them. If port 5173 is occupied, use `npm run dev -w client -- --port 5174` and set `CLIENT_ORIGIN=http://localhost:5174`. Vite proxies `/api` to port 5000; `API_PROXY_TARGET` can override its server-side target. Use the same hostname consistently (`localhost` and `127.0.0.1` are different cookie hosts).

## Environment

| Variable            | Location                     | Purpose                                                                |
| ------------------- | ---------------------------- | ---------------------------------------------------------------------- |
| `NODE_ENV`          | server                       | `development`, `test`, or `production`                                 |
| `PORT`              | server                       | HTTP port; default 5000                                                |
| `CLIENT_ORIGIN`     | server                       | Exact browser origin, no trailing slash; HTTPS required in production  |
| `MONGODB_URI`       | server                       | Required Atlas/replica-set connection; server only                     |
| `JWT_SECRET`        | server                       | Required independent random secret, at least 64 characters             |
| `CSRF_SECRET`       | server                       | A different random secret, at least 64 characters                      |
| `AUTH_TTL_SECONDS`  | server                       | Session/JWT/cookie lifetime; default 3600, range 300–86400             |
| `TRUST_PROXY`       | server                       | Reverse-proxy hop count (`false` or integer `1`–`5`; never `true`)     |
| `SERVE_CLIENT`      | server                       | `true` serves built `client/dist` SPA from Express (`/api` stays JSON) |
| `VITE_API_BASE_URL` | client                       | Public API prefix; default `/api`. Never put secrets in `VITE_*`.      |
| `STITCH_API_KEY`    | developer's user environment | Optional design tooling only; never used by the app                    |

Demo scheduler settings: `DEMO_SYNC_ENABLED` (`true`/`false`, default false), and `DEMO_SYNC_CRON` (valid cron expression, default `0 2 * * *`), evaluated in UTC. See `server/.env.example`.

The backend loads `server/.env` relative to its module; process variables take priority. Vite variables are public build-time settings. Restart affected processes after changing configuration. Authentication secrets in the committed template are intentionally blank. Existing Phase 1 environments need `npm run setup:env` and a transaction-capable MongoDB URI before using authentication and billing.

## Complete Phase 3 workflow

1. Configure a replica-set/Atlas MongoDB URI, run the local setup commands above, and start with `npm run dev`.
2. Register at `/register`, then choose **Cloud accounts** from the workspace navigation.
3. Choose **Initialize demo**, review its confirmation, and generate AWS/Azure/GCP sources. First initialization inserts **2,520 demo records** over 90 inclusive UTC days (1,080 AWS; 720 Azure; 720 GCP). Same-day repeat inserts zero.
4. Inspect actual current-month totals and synchronization activity. Click an account name to browse its stored records, date range, search and daily series. Try Sync again and verify unchanged records are skipped.
5. Add a new **CSV Import** account with the correct provider. Choose Import, then Download sample or use `docs/samples/billing-sample-aws.csv` for an AWS source.
6. Select/drop a CSV file, preview it, inspect column/row validation and duplicates, and confirm. Costs are revalidated and committed atomically. Uploading the same file again skips identical rows; conflicting costs block the entire import.
7. Try an invalid date, EUR currency, negative amount or mismatched provider and verify confirmation is blocked. No partial billing writes occur.
8. Review **Sync history**, provider/source/status filters and processed/inserted/updated counts. Retry is offered for failed demo jobs; CSV failures return to import.
9. Rename an account or archive it. Archival disables writes while keeping costs, account detail and history readable.

CSV rows represent daily aggregates for date/service/region/resource/project/environment/team. USD decimal strings become integer cents without floating-point parsing. The unique identity and duplicate policy are detailed in [API documentation](docs/API.md) and [architecture](docs/ARCHITECTURE.md).

## Scheduled demo synchronization

`DEMO_SYNC_ENABLED=false` is the default. Set it to `true` in `server/.env` and configure `DEMO_SYNC_CRON=0 2 * * *` for 02:00 UTC. Restart the backend after changes. Only non-archived DEMO accounts are eligible. CSV accounts update only through imports; no live provider connection is implied. Scheduler initialization is always disabled for `NODE_ENV=test`.

Each account uses a five-minute database lease and a transaction fence. Concurrent work is rejected; an expired worker cannot commit after lease takeover. A crashed lease can be reclaimed by another sync after expiry. Prefer one enabled scheduler instance to avoid redundant runs/history; leases protect accounts but do not elect a global scheduler leader. Jobs execute in-process without a durable queue, so the server must remain running. A scheduled run uses a 90-day generation window and retains older persisted history.

## Authentication API

All endpoints use the existing envelope: success is `{ success: true, message, data }`; failure is `{ success: false, message, data: null, error: { code, fields? } }`.

| Endpoint                      | Behavior                                                                                                  |
| ----------------------------- | --------------------------------------------------------------------------------------------------------- |
| `GET /api/health`             | Public liveness with current MongoDB state; existing Phase 1 behavior                                     |
| `GET /api/auth/csrf`          | Additional bootstrap endpoint; sets HTTP-only CSRF cookies and returns `{ csrfToken }`                    |
| `POST /api/auth/register`     | `{ displayName, workspaceName, email, password }`; creates account/workspace/session atomically; HTTP 201 |
| `POST /api/auth/login`        | `{ email, password }`; HTTP 200 on success, generic HTTP 401 for incorrect credentials                    |
| `POST /api/auth/logout`       | JSON `{}`; revokes the current session and clears cookies                                                 |
| `GET /api/auth/me`            | Current safe user and workspace DTOs, or HTTP 401                                                         |
| `GET /api/workspaces/current` | Current authorized workspace; query/header IDs cannot change the scope                                    |

Start with `GET /api/auth/csrf`, retain its cookies, then send its returned token in `X-CSRF-Token` plus the exact `Origin` and `Content-Type: application/json` on POSTs. Browser fetches include credentials. Registration/login return `{ user, workspace, csrfToken }`; the JWT is set only as an HTTP-only cookie and never appears in JSON. CSRF rotates after sign-in. Logout requires authentication and CSRF. All auth/workspace responses use `Cache-Control: no-store`.

Email is normalized and uniquely indexed. Registration requires names of 2–80 characters and a password of at least 12 characters and at most 72 UTF-8 bytes. Passwords retain spaces and are hashed using bcrypt cost 12. Duplicate emails return 409, invalid input 400, CSRF/origin violations 403, and excessive authentication traffic 429 with `Retry-After`. Unknown routes still return 404.

## Security and deployment decisions

- JWT verification pins HS256, issuer, audience and expiry. A persisted session is checked on every authenticated request, so logout prevents replay even before JWT expiry.
- Cookies are HTTP-only, host-only, `Path=/`, and `SameSite=Lax`. Production adds `Secure` and `__Host-` prefixes. Development supports local HTTP.
- Signed double-submit CSRF protection uses the established `csrf-csrf` library, binding tokens to the JWT or a random pre-login visitor cookie. Exact-origin checks also protect login and registration.
- MongoDB ownership checks scope workspaces by both the persisted user relationship and owner. The client cannot select another tenant with an ID. Phase 2 supports one owner and one workspace per user.
- Credential attempts share a 20-per-15-minute IP limit across login/registration; all `/auth` routes also have a 100-per-15-minute IP limit. The memory store is appropriate for one process; clustered deployment needs a shared store and trusted-proxy configuration appropriate to the platform. Proxy headers are not trusted by default.
- React stores user/workspace state and CSRF tokens in memory. JWTs never enter localStorage or sessionStorage. Refresh restores the session through `/auth/me`; the client retries a rejected CSRF request once with a fresh token.

For production, run `npm run build`, serve `client/dist` with SPA fallback, and forward `/api` to Express. Use HTTPS and same-site frontend/API hosting. Unrelated cross-site domains requiring `SameSite=None` are not supported by this setup. Run the backend using `npm start` with production environment variables and platform supervision. `npm run preview -w client` is a local build preview. No deployment is claimed.

## Design source and Stitch MCP

No approved designs existed at the start of Phase 2. The user delegated design creation and requested Stitch MCP setup. Actual Google Stitch generation produced login and registration designs plus a shared design system, exported under [docs/design/stitch](docs/design/stitch). React uses reusable layout/field/brand components, Tailwind tokens and a bundled Inter font, with mobile adaptations and real form behavior. Unsupported IAM/security claims present in the raw reference were replaced with accurate copy in the application.

Phase 3 additionally generated and exported Cloud Accounts, Add Cloud Account, Billing Import and Synchronization History screens in `docs/design/stitch-phase3/`, reusing the existing design system. The runtime replaces design-only sample values and state/simulation controls with API-backed data and real asynchronous behavior.

See [Stitch usage and connection details](docs/design/STITCH_USAGE.md). `.codex/config.toml` references `STITCH_API_KEY` from the local environment; no key is committed. The current machine also has the MCP registered in its user-level Codex configuration. Restart Codex after changing the environment to expose it as a native tool. Direct MCP initialization, generation and exports were verified during this implementation.

## Verification commands

```sh
npm test                   # Fast validation/configuration/HTTP tests; no MongoDB required
npm run test:integration   # Real ephemeral MongoDB, transactional auth, isolation, CSRF and limits
npx playwright install chromium
npm run test:e2e           # Real backend, Vite, temporary replica set and Chromium
npm run lint
npm run format:check
npm run build
npm run check              # Lint, formatting, fast tests and production build
npm audit
```

Tests use random secrets and isolated databases, not application or cloud credentials. Integration/browser tests download a MongoDB binary on first use. Browser tests require free ports 15000 and 15173 and close their temporary services afterward. Screenshots are written under ignored `test-results/`. `npm run format` formats source; raw Stitch exports are preserved without reformatting. GitHub Actions runs the checks on pushes/PRs; remote execution is not claimed until a push succeeds.

## Structure and documentation

```text
client/src/
  components/     auth/shared, billing primitives, analytics controls/charts
  context/        AuthProvider, context definition
  hooks/          useAuth, useHealth, cancellable useApiQuery
  layouts/        AppLayout, AuthLayout, ControlRoomLayout
  pages/          auth/public/shell, accounts/import/history, analytics/investigation/forecast
  services/       api, auth, health, billing
  utils/          auth-validation, exact signed USD display and filter/theme options
  assets/
client/tests/     auth, billing, analytics and unchanged shell browser tests
server/src/
  config/         environment, auth cookies, MongoDB
  controllers/    auth, workspace, health, billing, analytics
  models/         User, Workspace, AuthSession, CloudAccount, CostRecord, SyncLog
  middleware/     authentication, workspace authorization, CSRF, errors
  routes/         public API, authentication, protected billing and analytics
  services/       auth, accounts, billing, synchronization, providers/, analytics/
  validators/     strict request schemas
  utils/          API envelopes, errors, integer money/date/identity/CSV helpers
  jobs/           opt-in UTC demo scheduler
server/tests/     unit/HTTP, database and authentication integration, browser fixture
scripts/          setup-env, Stitch MCP/export tooling, isolated analytics benchmark
.codex/           credential-free Stitch MCP configuration
docs/             architecture, API, development log, Code0, design exports, CSV samples
```

See [architecture](docs/ARCHITECTURE.md), [development log](docs/DEVELOPMENT_LOG.md), and [Code0 disclosure](docs/CODE0_USAGE.md). No Code0 extension activity occurred in these phases. See [API reference](docs/API.md) for all implemented billing routes.

## Limitations and next phase

There is no email verification, password reset, MFA, workspace invitation/switching, or automatic session renewal. Session expiry requires a fresh login. Rate limits are process-local. A transaction-capable MongoDB deployment is required. Live connectors, budgets, anomaly detection and optimization remain unimplemented. Billing supports demo and CSV sources only, bounded to 256 KiB / 1,000 rows, USD, and pre-aggregated daily records. Forecasts use record presence as a coverage proxy and carry no accuracy guarantee. Phase 5 has not started.

## Complete Phase 4 workflow

1. Run `npm ci`, `npm run setup:env`, configure a replica-set/Atlas `MONGODB_URI`, then `npm run dev`.
2. Register or log in, visit `/cloud-accounts` and choose **Initialize demo**, or create a CSV account and import billing. Demo initialization creates 2,520 records across 3 providers for 90 UTC days on a fresh workspace.
3. Visit `/analytics` (Cost explorer). Select a UTC period and combine provider/account/service/region/project/team/environment/source filters, then **Apply filters**. Archived history is included unless excluded. The current URL preserves the view.
4. Change daily/weekly/monthly granularity, switch provider/service trend grouping or cumulative view, choose a breakdown dimension and Top-N, click a service/region/tag/account to investigate, and sort the grouped ledger. Missing observations appear as gaps or marked heatmap cells, never confirmed zero expenditure.
5. Export the active filtered breakdown or up to 5,000 detailed records. Exceeding the record limit rejects the export with a useful message. Share view copies the URL; recipients must still authenticate into the authorized workspace.
6. Visit `/forecast` and apply dimensions. Inspect actual MTD, partial today, completed-day MTD, the projected monthly estimate, input window and coverage. Insufficient covered history returns an unavailable state. Today is estimated once, without adding partial observed today again.

See [analytics methodology, examples and measured performance](docs/ANALYTICS_METHODOLOGY.md) and [API reference](docs/API.md). Actual Phase 4 Stitch PNG/HTML sources and manifest are in `docs/design/stitch-phase4/`. Runtime screens preserve the established theme and provide light/dark controls; design-only example figures and unsupported claims are not used.

`npm run benchmark:analytics` creates isolated temporary local MongoDB datasets (2,520 and 63,000 records), measures the full explorer and saves execution plans to ignored `.cache/analytics-benchmark.json`. It never connects to the application's configured database. `npm run test:integration` runs files sequentially to bound temporary database disk usage; tests remain isolated. On systems with a nearly full system temporary drive, set `TEMP` and `TMP` to an existing directory on a drive with sufficient space before running MongoDB-backed checks.

## Complete Phase 5 workflow

1. Start the app (`npm run dev`), sign in, and initialize demo data or import CSV billing records on `/cloud-accounts`.
2. Open **Budgets** (`/budgets`) and click **Create budget** (`/budgets/new`). Set a name, positive USD monthly limit, UTC `YYYY-MM` start month, optional scope filters (provider, account, service, region, project/team/environment or `__unallocated`), and thresholds (defaults `50%`, `80%`, `100%`).
3. Submitting evaluates the budget immediately against persisted `CostRecord` rows without requiring another billing import.
4. On the budget detail page (`/budgets/:id`), inspect observed MTD spend vs. limit, remaining/overspent, utilization %, separate forecast risk, historical monthly snapshots, associated alerts, **Evaluate now**, **Edit**, **Archive**, and **Open in Cost Explorer**.
5. Import additional billing records or run demo sync — budget evaluation runs automatically after commit without rolling back billing writes on evaluation errors. Repeated/concurrent evaluations never duplicate alerts for the same `(workspace, budget, periodKey, threshold)`.
6. Open **Alerts** (`/alerts`) to review unread count, filter by read/unread state or budget, mark individual alerts read, or **Mark all as read**. Read state is shared-workspace scoped (`readStateSemantics: "shared-workspace"`). No external email/Slack delivery is performed.

See [budget methodology and worked examples](docs/BUDGET_METHODOLOGY.md), [API reference](docs/API.md), and Phase 5 Stitch exports in `docs/design/stitch-phase5/`. Run `npm run benchmark:budgets` to measure batched evaluation latency against isolated temporary MongoDB data.

## Complete Phase 6 workflow

1. Start the app (`npm run dev`), sign in, and initialize demo data or import CSV billing records on `/cloud-accounts`.
2. Demo initialization automatically runs statistical anomaly detection over the latest 30 complete UTC days using up to 28 earlier days per baseline, naturally flagging built-in synthetic spikes without hardcoded anomaly rows.
3. Open **Anomalies** (`/anomalies`) to view open anomalies, high/critical count, estimated statistical excess (deviation estimate, not guaranteed savings), filters (date range, provider, severity, status, service search), and **Evaluate now**.
4. Click **Investigate** (`/anomalies/:id`) to inspect the actual-vs-median line chart (missing dates stay as gaps), exact statistical explanation, coverage caveats, observed regional/project/team/environment contribution tables, and investigation suggestions.
5. **Acknowledge**, **Resolve**, **Dismiss**, or **Reopen** with an optional note, or click **Open in Cost Explorer** with pre-filled scope and date filters.

See [anomaly methodology and worked examples](docs/ANOMALY_METHODOLOGY.md), [API reference](docs/API.md), and Phase 6 Stitch exports in `docs/design/stitch-phase6/`. Run `npm run benchmark:anomalies` to measure isolated detection latency.

## Complete Phase 7 workflow

1. Start the app (`npm run dev`), sign in, and initialize demo cloud accounts on `/cloud-accounts` (required before loading demo resources).
2. Open **Resources** (`/resources`) and click **Initialize demo resources** to idempotently seed 18 normalized AWS/Azure/GCP compute and block-storage resources and daily utilization telemetry (covering healthy, rightsizing, idle, unattached storage, missing memory, incomplete history, and unpriced scenarios).
3. Open **Recommendations** (`/recommendations`) to inspect conditional, non-overlapping monthly savings (mutually exclusive idle vs. rightsizing alternatives are excluded from totals), filter by category/priority/status, and **Evaluate now**.
4. Open a recommendation (`/recommendations/:id`) to view supporting telemetry (missing data remains gaps), cost comparison, preconditions, risks, limitations, and update lifecycle status (`OPEN`, `ACCEPTED`, user-reported `APPLIED`, `DISMISSED`).
5. Open **Advisor** (`/advisor`) to inspect the read-only deterministic action queue with strictly separated monetary impact types (budget variance, anomaly excess, estimated savings, unallocated tag spend) and deep links to underlying screens.

See [optimization methodology and worked examples](docs/OPTIMIZATION_METHODOLOGY.md), [API reference](docs/API.md), and Phase 7 Stitch exports in `docs/design/stitch-phase7/`. Run `npm run benchmark:optimization` for isolated evaluation measurements.

## Phase 8 unified dashboard & onboarding

Register or sign in to land on `/dashboard`:

- **Empty workspace**: follow the guided **Explore demo workspace** flow (initializes multi-cloud billing + anomaly detection, simulated resources + optimization rules, and an optional idempotent `$5,000.00` sample budget) or jump straight to **Add cloud account** / **Import CSV**.
- **Populated workspace**: inspect live observed MTD spend, month-end forecast, non-overlapping conditional savings (with live freshness check), open valid anomalies, 30-day multi-cloud spend trend, provider/service breakdowns, budget health, anomaly monitoring, top recommendations, and priority Advisor actions — all from a single `GET /api/dashboard/overview` request.
- See [DASHBOARD_INTEGRATION.md](docs/DASHBOARD_INTEGRATION.md), run `npm run benchmark:dashboard`, and view actual screenshots under `docs/screenshots/`.
