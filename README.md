# CloudLedger

Cloud FinOps & Cost Optimization Platform for the Software Developer Internship assessment. **Phase 3: multi-cloud billing and synchronization.** Secure authentication, workspace isolation and the public health/overview remain available. Demo and CSV sources now feed an append-only USD billing ledger. Advanced cost dashboards, budgets, anomalies and optimization remain later work.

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

| Variable            | Location                     | Purpose                                                               |
| ------------------- | ---------------------------- | --------------------------------------------------------------------- |
| `NODE_ENV`          | server                       | `development`, `test`, or `production`                                |
| `PORT`              | server                       | HTTP port; default 5000                                               |
| `CLIENT_ORIGIN`     | server                       | Exact browser origin, no trailing slash; HTTPS required in production |
| `MONGODB_URI`       | server                       | Required Atlas/replica-set connection; server only                    |
| `JWT_SECRET`        | server                       | Required independent random secret, at least 64 characters            |
| `CSRF_SECRET`       | server                       | A different random secret, at least 64 characters                     |
| `AUTH_TTL_SECONDS`  | server                       | Session/JWT/cookie lifetime; default 3600, range 300–86400            |
| `VITE_API_BASE_URL` | client                       | Public API prefix; default `/api`. Never put secrets in `VITE_*`.     |
| `STITCH_API_KEY`    | developer's user environment | Optional design tooling only; never used by the app                   |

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
  components/     auth/shared components; billing tables, dialogs, badges and ledger
  context/        AuthProvider, context definition
  hooks/          useAuth, useHealth, cancellable useApiQuery
  layouts/        AppLayout, AuthLayout, ControlRoomLayout
  pages/          auth/public/shell plus accounts, account detail, import and history
  services/       api, auth, health, billing
  utils/          auth-validation, exact USD display and filter options
  assets/
client/tests/     auth.spec.js, billing.spec.js, unchanged shell.spec.js
server/src/
  config/         environment, auth cookies, MongoDB
  controllers/    auth, workspace, health, billing
  models/         User, Workspace, AuthSession, CloudAccount, CostRecord, SyncLog
  middleware/     authentication, workspace authorization, CSRF, errors
  routes/         public API, authentication, protected billing
  services/       auth, accounts, billing, demo initialization, synchronization, providers/
  validators/     strict request schemas
  utils/          API envelopes, errors, integer money/date/identity/CSV helpers
  jobs/           opt-in UTC demo scheduler
server/tests/     unit/HTTP, database and authentication integration, browser fixture
scripts/          setup-env.mjs, optional Stitch MCP and export tooling
.codex/           credential-free Stitch MCP configuration
docs/             architecture, API, development log, Code0, design exports, CSV samples
```

See [architecture](docs/ARCHITECTURE.md), [development log](docs/DEVELOPMENT_LOG.md), and [Code0 disclosure](docs/CODE0_USAGE.md). No Code0 extension activity occurred in these phases. See [API reference](docs/API.md) for all implemented billing routes.

## Limitations and next phase

There is no email verification, password reset, MFA, workspace invitation/switching, or automatic session renewal. Session expiry requires a fresh login. Rate limits are process-local. A transaction-capable MongoDB deployment is required. Live cloud billing connectors, advanced cost dashboards, budgets, forecasts and optimization remain unimplemented. Billing currently supports demo and CSV sources only. Imports are bounded to 256 KiB / 1,000 rows, USD, and pre-aggregated daily records. Phase 4 has not started.
