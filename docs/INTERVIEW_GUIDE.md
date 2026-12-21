# Technical Interview Guide — CloudLedger

Every answer below maps directly to the **implemented code** in this repository — no hypothetical or unimplemented features.

---

## 1. Architecture & Stack

### Why CloudLedger and why MERN?

Cloud FinOps requires transactional onboarding/billing writes, flexible multi-dimensional aggregation over billing records, strict server-side calculations, and a data-dense interactive UI. MERN fits cleanly:

- **MongoDB** replica set handles multi-document ACID transactions (registration & billing import commits) plus fast `$facet` / `$dateTrunc` aggregation pipelines over `CostRecord`.
- **Express 5** (ES modules) gives explicit security middleware ordering (Helmet → CORS → Morgan → JSON limit → cookies → CSRF → auth → workspace ownership → routes → error handler).
- **React 19 + Vite 8 + Tailwind 4 + Recharts 3** deliver lazy-loaded analytical views with URL-synced state and zero browser token storage.

### Why a modular monolith instead of microservices?

A single Express deployable keeps transaction boundaries simple, removes inter-service network latency/auth overhead, simplifies local evaluation and CI, and avoids premature infrastructure (no Redis, Kafka, or Kubernetes). Clean internal layers (`models/`, `validators/`, `utils/`, `services/`, `controllers/`, `routes/`) allow individual modules to be extracted later if scale demands it.

### Repository execution-order walkthrough

1. **Bootstrap**: `server/src/server.js` → `loadConfig()` (`config/env.js`) → `connectDatabase()` (`config/database.js`) → `Promise.all(Model.init())` for all 13 models → `createApp(config)` (`app.js`) → `app.listen(port)` → optional `startDemoScheduler()` (`jobs/demo-sync.job.js`).
2. **HTTP Request Path**: `app.js` applies `helmet` CSP, `Permissions-Policy`, exact-origin credentialed `cors`, path-only `morgan`, `express.json({ limit: '1mb' })`, `cookieParser`, routes, JSON 404 for `/api/*`, optional SPA fallback (`SERVE_CLIENT=true`), and centralized `errorHandler` (`middleware/error-handler.js`).
3. **Protected Write**: `authenticate()` (`middleware/authenticate.js`) verifies HS256 JWT + live `AuthSession` → `authorizeWorkspace()` (`middleware/authorize-workspace.js`) checks `{ _id: req.user.workspaceId, ownerId: req.user._id }` → rate limiter → `csrf.protect()` (`middleware/csrf.js`) → `validateBody(zodSchema)` → controller → service → MongoDB.

---

## 2. Security & Multi-Tenant Isolation

### How do authentication and CSRF work together?

- Passwords use `bcrypt` cost 12 with a random dummy hash on unknown emails (constant-behavior `401 INVALID_CREDENTIALS`).
- Login/register create an `AuthSession` UUID doc in MongoDB and sign an HS256 JWT (`sub`, `jti`, `iss`, `aud`, bounded `exp`) stored **only** in an `HttpOnly`, `SameSite=Lax`, host-only cookie (`Secure` + `__Host-` prefixed in production).
- Logout deletes the `AuthSession` row immediately so replaying an unexpired JWT fails with `401`.
- CSRF uses `csrf-csrf` signed double-submit tokens bound to the auth cookie (or random pre-login visitor cookie). Every mutation checks exact `Origin`, `Content-Type: application/json`, and `X-CSRF-Token`. Tokens rotate on sign-in.

### How is workspace isolation enforced?

- `authorizeWorkspace` derives `req.workspace` exclusively from `req.user.workspaceId` owned by `req.user._id`.
- Client-supplied `workspaceId` values in query/body/headers are rejected by Zod `.strict()` schemas or ignored.
- Every query, aggregation `$match`, and cross-collection lookup (`requireAccount` in `cloud-account.service.js`) filters by `workspaceId`.

### What HTTP security hardening exists?

- Tightened Helmet CSP (`default-src 'self'`, `font-src 'self' data:` with self-hosted Inter, `connect-src 'self'`, `frame-ancestors 'none'`, `object-src 'none'`, `style-src 'self' 'unsafe-inline'` for Recharts/React inline styling, prod-only `upgrade-insecure-requests` & HSTS), `X-Frame-Options: DENY`, `Permissions-Policy`, `Cache-Control: no-store` on all authenticated routers, regex escaping on search inputs, and CSV formula-injection neutralization (`safeCsvCell`).

---

## 3. Data Integrity & Financial Precision

### Why integer USD cents and `BigInt`?

Floating-point math causes rounding drift (`0.1 + 0.2 !== 0.3`). Every cost uses integer cents (`costAmountMinor`, validated safe integers bounded by `MAX_COST_MINOR`). Ratios use integer basis points (`1% = 100 bps`), and threshold/forecast projections (`meetsThreshold` in `utils/budget.js`, `forecastFromObservations` in `services/analytics/forecast.service.js`) use exact `BigInt` cross-multiplication before final rounding.

### How does billing ingestion stay append-only and idempotent?

- `CostRecord` is append-only with unique `{ workspaceId, cloudAccountId, sourceKey }` (`sourceKey` is a SHA-256 hash of normalized UTC date/service/region/resourceId/tags in `utils/billing.js`).
- `synchronization.service.js` acquires a 5-minute database lease (`syncLock`, `lockExpiresAt`) on `CloudAccount`, validates CSV rows atomically (all-or-nothing rejection on invalid or conflicting amounts), and commits `CostRecord.insertMany` + `SyncLog` completion inside one MongoDB transaction with lease fencing.
- Re-uploading identical CSV rows or re-running demo sync inserts `0` duplicates.

### How do MongoDB aggregations avoid N+1 and raw-record loading?

- `services/analytics/aggregation.service.js` executes a single `$match` (workspace + authorized accounts + date ranges) followed by `$facet` pipelines producing stats, daily observations, `$dateTrunc` UTC trends, 7 breakdowns, and variance waterfalls server-side.
- `budget-evaluation.service.js` batches up to 20 budgets per `$facet` aggregation.
- `anomaly-detection.service.js` aggregates daily `(cloudAccountId, service, date)` totals in MongoDB before running statistics in Node.js.
- `optimization.service.js` fetches all compute utilization rows in a single batched query.

---

## 4. Analytical & FinOps Engines

### How does 7-day expenditure forecasting work?

`forecastFromObservations` (`services/analytics/forecast.service.js`, `recent-seven-complete-calendar-days-v1`):

- Excludes the partial current UTC day from model inputs.
- Requires every selected account to have observations on all **7 preceding complete UTC days** and every **elapsed complete day of the current month**; otherwise returns `available: false` (`INSUFFICIENT_COVERAGE`) rather than fabricating zero.
- Uses `BigInt` rational rounding: `completedMTD + round(sevenDaySum * remainingCalendarDays / 7)`. Leap-year February (29 days) is handled naturally via UTC calendar utilities.

### How do budget snapshots and alerts prevent drift & duplicates?

- `BudgetPeriod` snapshots `{ name, amountMinor, scope, thresholdsBps }` per unique `{ workspaceId, budgetId, periodKey }` so editing a budget never rewrites closed prior months.
- `BudgetAlert` enforces unique `{ workspaceId, budgetId, periodKey, thresholdBasisPoints }` with atomic `updateOne(..., { $setOnInsert }, { upsert: true })` and E11000 handling, guaranteeing idempotency across retries and concurrent evaluations.
- Phase 9 added `Budget.onboardingKey: 'DEMO_SAMPLE'` with a partial unique index to eliminate concurrent sample-budget duplicates.

### How does statistical anomaly detection work?

`utils/anomaly.js` (`rolling-median-mad-v1`):

- Canonical granularity: `workspaceId + cloudAccountId + service + UTC date` (avoids duplicate tag-level alerts).
- 28-day rolling lookback, min 14 observed days, excludes evaluated day, future days, and incomplete today. Missing days are skipped (never zero-filled).
- Computes exact **half-cent integer medians** and **MAD** (no premature rounding). Flags only upward spikes meeting modified z-score ≥ `3.5`, excess ≥ `\$10.00`, and relative increase ≥ `50%` (when baseline > 0).
- Zero-MAD fallback applies deterministic monetary + relative thresholds without dividing by zero or emitting `Infinity`.
- Zero baseline returns `relativeIncreaseBps: null`.
- Severity (`LOW`/`MEDIUM`/`HIGH`/`CRITICAL`) scales monotonically with absolute dollar excess.
- Original detection snapshot (`originalEvidence`) and user lifecycle state (`OPEN`/`ACKNOWLEDGED`/`RESOLVED`/`DISMISSED`) are preserved across reevaluations.

### How does resource optimization prevent double-counting savings?

- Three deterministic rules in `utils/optimization.js`: `idle-compute-v1`, `compute-rightsizing-v1`, and `unattached-storage-v1`, using a versioned `simulated-sku-catalog-v1` (explicitly not live official SKU pricing).
- An idle running instance can match **both** idle and rightsizing; only the higher-precedence primary rule (`idle-compute-v1`) sets `includedInSavingsTotal = true`.
- Both `getRecommendationsSummary` and `advisor.service.js` verify **live** `CloudResource.archivedAt: null` and 7-day `isEvidenceFresh` so stale evidence never inflates savings (a real bug caught and fixed in Phase 9, `CL9-001`).
- User-reported `APPLIED` is tracking only — never certified realized savings and never mutates cloud infrastructure.

### Why is the FinOps Advisor deterministic (no LLM)?

Financial figures, budget variance, statistical excess, conditional savings, and unallocated spend must be reproducible, auditable, and strictly kept as **separate monetary concepts** (never summed into one misleading number). Deterministic prioritization guarantees explainable, zero-hallucination output without external API keys.

---

## 5. Testing, Performance, Deployment & Limitations

- **Testing pyramid**: `58` unit/HTTP contract tests (no DB needed) + `66` real ephemeral MongoDB replica-set integration tests (transactions, races, isolation, CSV, rollovers) + `25` Playwright Chromium E2E tests (real frontend + backend + DB, verified green twice consecutively). Total: **149 automated tests**.
- **Performance** (local ephemeral MongoDB, 3 accounts / 2,520 rows / 18 resources): dashboard overview `62.06 ms` median, analytics `last90` `102.10 ms` (`IXSCAN`), bounded local concurrent HTTP load test `400/400` succeeded (`0` errors).
- **Deployment & CI/CD**: Single-origin Render Node 24 LTS web service (`SERVE_CLIENT=true`, `TRUST_PROXY=1`, `/api/health/ready`, `render.yaml`) + MongoDB Atlas M0 replica set (transactions supported on MongoDB 8.0) + GitHub Actions CI (`.github/workflows/ci.yml`).
- **Honest limitations**:
  1. Process-local rate limiters and evaluation single-flight locks (single-instance deployment only).
  2. Free Render services sleep after 15 min inactivity (scheduled cron should stay `false` on free tier).
  3. Single owner per workspace (no team RBAC/invitations yet).
  4. Demo/simulated billing & resource SKU pricing; no live AWS/Azure/GCP SDK connectors.
  5. Next scaling steps: Redis-backed rate limiting & distributed locks, `bulkWrite` batching for optimization/anomaly persistence, shared analytics reuse inside `dashboard.service.js`, and optional read-only provider ingestion adapters.
