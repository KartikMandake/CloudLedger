# Architecture

## Implemented scope

Phases 1–4 provide the MERN foundation, secure authentication, workspace isolation, multi-cloud demo/CSV accounts, an append-only USD ledger, synchronization, cost analytics and transparent run-rate forecasting. Actual Stitch exports supply authentication, billing and analytics designs. Budgets, anomaly detection, recommendations and live cloud connectors remain later work.

```mermaid
flowchart LR
  Browser[React Router and AuthProvider] --> Client[Fetch client: credentials and CSRF]
  Client --> Proxy[Vite or production API proxy]
  Proxy --> Express[Express security middleware]
  Express --> Auth[Auth routes and validators]
  Auth --> Services[Authentication service]
  Services --> DB[(MongoDB replica set)]
  Express --> Protected[JWT and persisted session checks]
  Protected --> Ownership[User and workspace ownership query]
  Ownership --> DTO[Explicit safe DTO]
```

## Repository and responsibilities

npm workspaces share one lockfile and tooling. Client/server are independently startable. ES modules are used throughout. The Express app factory remains separate from process bootstrap, allowing Phase 1 HTTP tests to run without MongoDB. Bootstrap validates environment settings, connects MongoDB, initializes model indexes, then listens; signal handling closes HTTP connections and MongoDB.

| Layer       | Responsibility                                                                    |
| ----------- | --------------------------------------------------------------------------------- |
| config      | Environment validation, database lifecycle, cookie names and flags                |
| routes      | Paths and middleware order; no business logic                                     |
| validators  | Strict request schemas, normalized email and bounded password/name inputs         |
| controllers | HTTP status/cookies and safe response envelopes                                   |
| services    | Hashing, transactional registration, credential verification and session creation |
| models      | User, Workspace, AuthSession, indexes and constraints                             |
| middleware  | Authentication, workspace authorization, CSRF and centralized errors              |
| utils       | Response envelopes and known application errors                                   |
| jobs        | Opt-in UTC demo synchronization; no initialization in tests                       |
| tests       | Unit/HTTP contracts, real database integration and browser workflows              |

Middleware order is Helmet → credentialed exact-origin CORS → path-only logging → bounded JSON → cookie parsing → public API → auth/workspace router → not-found → centralized errors. The auth router applies no-store headers, IP limits, CSRF checks and strict validation before credential services. Protected reads verify JWT/session and authorize the workspace before serializing data.

## Authentication data model

| Entity      | Fields and indexes                                                                 | Invariants                                                                                            |
| ----------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| User        | displayName, email, passwordHash, workspaceId, timestamps; unique normalized email | passwordHash excluded from normal queries and JSON; workspace relationship immutable through Mongoose |
| Workspace   | name, ownerId, timestamps; unique ownerId                                          | One owner/workspace per user in Phase 2; ownership checked at query time                              |
| AuthSession | UUID `_id`, userId, expiresAt, timestamps; userId index and TTL expiresAt index    | No raw JWT stored; session must exist and be unexpired on every authenticated request                 |

Registration preallocates user/workspace IDs and creates all three documents in one MongoDB transaction. Duplicate email races are resolved by the unique index; rollback prevents orphan workspaces/sessions. Atlas or a replica set is required; standalone MongoDB does not provide the necessary transaction support. Model indexes are initialized before the application listens.

Response DTOs explicitly allow only user `{ id, displayName, email }` and workspace `{ id, name }`. Password hashes, internal session documents, raw JWTs and database error details are not returned. Service-local results carry the JWT only as far as the cookie-setting controller.

## Authentication and authorization decisions

1. Passwords use bcrypt cost 12. Passwords are not trimmed; registration requires at least 12 characters and at most 72 UTF-8 bytes to avoid silent bcrypt truncation. Login checks both unknown users and wrong passwords through bcrypt, returning the same generic 401. A random dummy hash avoids a fast return for missing users.
2. `jsonwebtoken` issues an HS256 JWT with subject=user ID, UUID session `jti`, issuer `cloudledger`, audience `cloudledger-web` and a bounded expiry. Verification pins algorithm/issuer/audience. Current identity is reloaded from MongoDB rather than trusting client workspace claims.
3. Server sessions make logout immediately revocable. JWT expiry and stored expiry are independently enforced. MongoDB TTL cleanup is housekeeping, not the security boundary; delayed TTL deletion does not extend a session.
4. HTTP-only cookies are host-only, `Path=/`, `SameSite=Lax`. Production uses `Secure` and `__Host-` prefixes with HTTPS origins. Development permits local HTTP. No authentication material is put in browser storage. This setup expects same-site frontend/API hosting; production should prefer a common reverse proxy.
5. CSRF uses the established `csrf-csrf` signed double-submit library. The token binds to the JWT cookie, or a random HTTP-only visitor cookie before authentication. `GET /api/auth/csrf` bootstraps token/cookies. Mutations require the custom header, JSON content type and the exact allowed `Origin`. Login and registration are covered; successful authentication rotates the token. Logout clears all three cookies. CSRF tokens may be returned as JSON; JWTs may not.
6. `authenticate` verifies JWT/session/user. `authorizeWorkspace` always queries `{ _id: req.user.workspaceId, ownerId: req.user._id }`. Query/header IDs cannot select a different workspace. Future entity queries must likewise scope both the requested resource and authorized workspace; accepting a valid ObjectId alone is never authorization.
7. Credential attempts share a 20-per-15-minute IP limiter across login and registration. All `/auth` requests share a separate 100-per-15-minute cap. Rejections use the standard JSON envelope and Retry-After. Limits are per process; multi-instance production requires a shared store and platform-specific trusted proxy setup. Untrusted forwarding headers are not used as client identity.
8. Environment validation rejects missing/placeholder/identical JWT and CSRF secrets, invalid ports/origins, insecure production origins and invalid token lifetimes. Local setup generates independent random secrets and never prints them. Logs exclude bodies, cookies, tokens and query parameters; unexpected errors are sanitized.

Security references: [OWASP CSRF guidance](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html), [OWASP session guidance](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet/), and the installed library API documentation. CSRF library internals are used as supplied rather than implementing a new cryptographic mechanism.

## Frontend architecture and design

| Directory  | Responsibility                                                              |
| ---------- | --------------------------------------------------------------------------- |
| components | Reusable fields, branding, loading/error and route boundaries, health panel |
| pages      | Auth form configuration, public overview, protected shell, not-found        |
| layouts    | Public/app shell and Stitch-based split authentication layout               |
| hooks      | `useAuth` context access and cancellable health loading                     |
| context    | AuthProvider; safe user/workspace state and restoration lifecycle           |
| services   | Credentialed API client, in-memory CSRF cache and endpoint functions        |
| utils      | Pure client-side field validation                                           |
| assets     | Reserved; Inter is bundled through its font package                         |

`AuthProvider` restores `/auth/me` after a refresh and distinguishes loading, anonymous, authenticated and restoration-error states. Protected routes wait for restoration, redirect anonymous visitors to `/login`, and display retry for network errors. Guest auth routes redirect authenticated users to `/dashboard`. The public overview stays at `/`, preserving Phase 1 functionality and regression tests.

`AuthPage` shares one layout and field component between login and registration. Form state handles invalid fields, server conflicts, wrong credentials, pending submissions, rate limits and network failures. Password visibility controls are labeled, errors are associated with their fields, and focus rings remain visible. Logout waits for the server response before removing the client session; network failures remain actionable.

The fetch client includes cookies and uses a 10-second timeout. It obtains CSRF on demand, deduplicates concurrent bootstrap requests, stores tokens only in memory, adopts rotated tokens after login/registration, and retries a CSRF-rejected mutation once. Other failed operations are not silently retried. Expired authentication responses clear local identity through a shared event.

Stitch source HTML, screenshots, request and design-system tokens are archived in `docs/design/stitch/`. Runtime components retain the split layout, palette, Inter font, hierarchy and infrastructure motif, replacing reference-only scripts with React behavior, Material icons with Lucide and CDN styling with compiled Tailwind 4. Unsupported IAM claims in the generated reference are not displayed. Mobile collapses the story to a compact brand header. See [design provenance](design/STITCH_USAGE.md).

## Authentication workflows and routes

- Register: bootstrap CSRF → validate request → hash password → transactional User/Workspace/AuthSession creation → JWT cookie and rotated CSRF → dashboard.
- Login: bootstrap CSRF → validate → generic credential check → owner/workspace check → persisted session/JWT cookie and rotated CSRF → dashboard.
- Refresh: `/auth/me` → verify JWT/session → reload user and scope → restore context.
- Workspace read: authenticate → resolve the persisted workspace relationship and owner → safe DTO.
- Logout: verify CSRF/origin and authentication → delete current session → clear cookies → anonymous login screen.

| Method and route              | Status                                                                             |
| ----------------------------- | ---------------------------------------------------------------------------------- |
| `GET /api/health`             | Implemented Phase 1 public liveness; MongoDB state reported separately             |
| `GET /api/auth/csrf`          | Added Phase 2 bootstrap; the five requested endpoint names are otherwise unchanged |
| `POST /api/auth/register`     | Implemented, HTTP 201                                                              |
| `POST /api/auth/login`        | Implemented, HTTP 200/401                                                          |
| `POST /api/auth/logout`       | Implemented, authenticated and CSRF-protected                                      |
| `GET /api/auth/me`            | Implemented, authenticated and workspace-authorized                                |
| `GET /api/workspaces/current` | Implemented, authenticated and workspace-authorized                                |

All endpoints use `{ success, message, data }`; errors add `{ error: { code, fields? } }` with `data: null`. Known failures have stable codes/statuses. Existing malformed/oversized JSON and unknown-route behavior is preserved. Health is liveness, not database-gated readiness.

## Proposed later entities

The Phase 1 organization/membership proposal is refined to a single-owner Workspace in Phase 2. Collaboration and organization-wide roles remain undecided; do not infer invitations or multi-workspace access from the current model. Later tenant data must use workspaceId consistently.

| Entity         | Proposed fields                                                                                     | Likely constraints/access patterns                                        |
| -------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Membership     | workspaceId, userId, role                                                                           | Unique workspace/user if collaboration is added                           |
| Resource       | workspaceId, cloudAccountId, externalResourceId, type, region, utilization, observedAt              | Unique tenant/account/resource; consider separate time-series utilization |
| Budget         | workspaceId, name, amount, currency, period, scope, thresholds                                      | Tenant/period index; comparable currencies and valid intervals            |
| Anomaly        | workspaceId, account, timeWindow, expected/actual cost, evidence, severity, status, detectorVersion | Tenant/time/status index; explainable evidence                            |
| Recommendation | workspaceId, resourceId, type, explanation, estimatedSavings, currency, status                      | Reviewable assumptions; no automatic destructive cloud action             |
| Forecast       | workspaceId, scope, generatedAt, horizon, modelVersion, predictions, interval                       | Input cutoff and uncertainty preserved                                    |
| Alert          | workspaceId, recipientId, sourceType/sourceId, channel, status, delivery timestamps                 | Deduplicated delivery and retry policy                                    |
| IngestionRun   | workspaceId, account, source, timeRange, cursor, status, counts, timestamps                         | Idempotent checkpoints and safe failure metadata                          |

Proposed overall workflow: authorize account onboarding → validate provider read permissions → ingest/normalize/idempotently persist costs → aggregate with freshness → evaluate budgets/anomalies → deliver deduplicated alerts → produce reviewable resource recommendations. Phases 3–4 implement bounded demo/CSV ingestion, synchronization, ledger analytics and deterministic run-rate forecasts; provider permissions, budgets, anomalies, alerts and recommendations remain future work. The proposed persistent Forecast entity is not needed for Phase 4's on-demand estimates. Preserve UTC timestamps and compatible currencies; never sum incompatible currencies silently.

Proposed routes, all requiring workspace/resource authorization:

| Area                      | Candidate endpoints, not implemented                                                                   |
| ------------------------- | ------------------------------------------------------------------------------------------------------ |
| Accounts/import           | `GET/POST /api/workspaces/current/cloud-accounts`, account detail/delete, account sync, ingestion runs |
| Costs                     | `GET /api/workspaces/current/costs/summary`, `/costs/trends`, `/costs/breakdown`                       |
| Budgets                   | `GET/POST /api/workspaces/current/budgets`, `GET/PATCH/DELETE /api/workspaces/current/budgets/:id`     |
| Resources                 | `GET /api/workspaces/current/resources`                                                                |
| Anomalies/recommendations | Scoped list/detail/status-update endpoints                                                             |
| Forecasts/alerts          | Scoped forecast list, alert list/status and notification preferences                                   |

Later API work must decide versioning, bounded date ranges, cursor pagination, idempotency, currency conventions and allowed operations before implementation. Add a separate readiness endpoint if the hosting platform needs database-gated probes.

## Validation and operational boundaries

Unit/HTTP tests need no MongoDB. Integration tests use a real temporary replica set and verify persistence, atomic duplicate handling, bcrypt, cookie policy, authentication expiry, revocation, ownership, CSRF and rate limits. Browser tests use the actual server entrypoint, Vite and Chromium, covering complete auth workflows plus unchanged Phase 1 shell tests. No external cloud or production database is used.

Node 24 is the recommended LTS target and configured CI version. Local execution uses Node 26.4.0/npm 11.17.0; remote CI/deployment results are not claimed. GitHub Actions checks lint, formatting, fast tests, integration, build and browser behavior. Limitations include process-local rate limiting, single-owner workspaces, no email verification/reset/MFA or session refresh, and no live provider connector. Analytics and forecasting limits are described below. Phase 5 has not started.

## Phase 3 billing and synchronization architecture

### Models and granularity

| Model        | Required data and constraints                                                                                                                                                                                                                                                                                                  |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| CloudAccount | workspaceId, accountName, immutable provider/sourceType, status, lastSyncAt, timestamps. Optional demoKey/seed support reproducible initialization. Private syncLock/lockExpiresAt support leased synchronization. Workspace/creation index and partial unique workspace/demoKey index prevent duplicate default demo sources. |
| CostRecord   | workspaceId, cloudAccountId, UTC date, service, region, optional resourceId, integer costAmountMinor, USD currency, bounded project/environment/team tags, sourceType and timestamps. No API updates/deletes expenditure.                                                                                                      |
| SyncLog      | Scoped account/provider/source/type, RUNNING/SUCCEEDED/FAILED, start/completion timestamps, processed/inserted/updated/skipped counters, safe errorSummary. Neither file contents nor credentials are stored in logs.                                                                                                          |

One record is a **daily aggregate for one account/date/service/region/resource/project/environment/team tuple**. Optional dimensions normalize to empty strings and text is trimmed. Case remains significant. `sourceKey` is the fixed-length SHA-256 digest produced by Node's established hash API over the canonical JSON tuple. This avoids ambiguous delimiter concatenation and bounds index-key length even for escaped or Unicode labels. The unique index is `(workspaceId, cloudAccountId, sourceKey)`; provider/source are fixed on the account. Additional indexes cover workspace/account/date/id and workspace/date/service/region/resource. UTC dates use midnight Date values; timestamps represent actual execution time.

Money enters as a plain USD decimal string. Parsing splits whole/fractional digits and uses BigInt to construct cents, rejecting negatives, exponents, separators and precision beyond two decimals. Stored amounts are safe integer Numbers with a per-row maximum of 999,999,999,999 cents. MongoDB sums are checked for safe-integer overflow before serialization. The client formats integer cents directly with BigInt; chart axes are display-only and financial totals come from the backend.

### Adapter boundaries

`services/providers/` exports DEMO and CSV adapters with `sourceType` and `loadRecords(account, options)`. Adapters are provider-aware and return normalized records, or CSV records plus totalRows/duplicates/errors. Orchestration does not mix HTTP concerns, source parsing or synthetic generation. Adding a live connector later requires an explicit new source/model policy and provider adapter; Phase 3 accepts no credentials and never marks an account as live-connected.

The demo adapter defines provider-specific services, two regions per provider and stable resources/tags. A deterministic non-security seed mixer supplies bounded jitter, with integer factors for weekend traffic, regional differences, gradual absolute-date growth, and predefined compute/database spikes. Absolute-date factors ensure overlapping rolling windows reproduce identical past values. New default demo accounts use workspace/provider/v1 seeds; custom demo accounts persist their own seed. The generator returns 90 days ending on UTC today: 12 AWS records/day, 8 Azure/day and 8 GCP/day, totaling 2,520. Repeated generation on the same day inserts none; the next day can add 28 records. Previously stored days are retained. Changing the v1 formula later requires a deliberate migration/version policy; conflicting costs will not silently replace history.

The CSV adapter uses maintained `csv-parse` with strict headers/column counts, UTF-8 BOM support and bounded records. Uploads are JSON text to preserve the established JSON-only CSRF middleware. File bytes are capped at 256 KiB, records at 1,000 and parser records at 8,192 characters. Browser decoding rejects invalid UTF-8, and server validation rejects malformed/binary/replacement/unpaired text, unsupported MIME/name metadata and invalid rows. Only the documented columns are accepted; daily amounts must already be aggregated by the import contract. Native provider-specific raw exports require an explicit normalization adapter in a future phase.

### Preview, deduplication and atomic import

Preview and confirmation invoke the same CSV adapter and identity/amount comparison function. Preview returns new/unchanged/conflicting/invalid counts, a first-50 normalized table, and all row-specific errors. Row numbers are logical CSV rows including header row 1; embedded control characters in dimension values are rejected. Identical identities and amounts within a file or database are skipped. Different amounts for an existing identity are conflicts. Any invalid/conflicting row rejects the complete import.

No preview upload or reservation is stored server-side. Confirmation resubmits and revalidates the file, reacquires account scope and rechecks the database inside the write transaction. An intervening import therefore cannot change the meaning of a preview into an overwrite. Monetary records, successful account state/lastSyncAt, and completed log counters commit together. Failures roll back all financial changes and finalize a sanitized failed log outside the rolled-back transaction. The upload text is not retained after processing. Templates and samples use a CSV escaping helper that neutralizes spreadsheet formula prefixes.

### Lease and execution lifecycle

```mermaid
flowchart TD
  Request[Authenticated manual request or eligible cron account] --> Scope[Resolve account and source within workspace]
  Scope --> Lease[Atomic acquire of five-minute database lease]
  Lease --> Log[Create RUNNING SyncLog]
  Log --> Adapter[Load and normalize demo or CSV records]
  Adapter --> Tx[Transaction: verify current unexpired lease token]
  Tx --> Compare[Compare stable identities and amounts]
  Compare -->|valid| Insert[Insert missing records only]
  Insert --> Commit[Commit records, READY state and SUCCEEDED log]
  Compare -->|invalid or conflict| Rollback[Rollback all billing writes]
  Adapter -->|error| Failure[Sanitized FAILED log; release owned lease]
  Rollback --> Failure
```

A conditional account update grants one token-bearing lease. Other work receives 409 SYNC_BUSY. The transaction writes/fences the account using the exact token and unexpired lease, so a stale worker cannot commit after takeover. Metadata changes/archival reject an active lease. On success the transaction clears the lease; on failure cleanup only clears a matching owned token, preserving any successor's lease. A crash can leave a RUNNING event/lock until expiry; the next synchronization reclaims it and marks expired prior events failed. History may show a stale RUNNING event until that recovery occurs. No lease heartbeat or durable queue is implemented.

Jobs run synchronously with bounded input, not as simulated background actions. Logs use JSON event names, IDs and counters; exception text/file contents are excluded. `recordsUpdated` is intentionally zero. Manual CSV sync is rejected: additional imports are its only update path. Archival is idempotent and never deletes cost/log history or silently restores a demo source. Explicit demo initialization reports per-provider outcomes rather than claiming an all-provider transaction.

### Scheduling and multiple instances

Only process bootstrap calls `startDemoScheduler`, after database/index initialization. `createApp` never starts jobs, and the scheduler returns null for NODE_ENV=test even if enabled. Defaults are disabled and `0 2 * * *`; cron uses UTC and node-cron's noOverlap option. Eligible accounts have source DEMO and are not archived. The cursor processes them sequentially, with the same leased service used for manual sync. CSV accounts are never fetched as if they were live providers.

Database account leases protect writes across application instances, but there is no cluster-wide cron leader: multiple enabled schedulers may generate redundant sequential no-op runs and log entries. Enable scheduling on one designated process or coordinate externally. In-process jobs do not survive restarts or run while the server is stopped. The 90-day window repairs recent demo gaps; longer missing history requires a separately specified backfill. Clocks must be synchronized; an operation exceeding its five-minute lease fails safely. MongoDB replica-set/Atlas transactions remain required.

### API and frontend integration

Required root `/api/cloud-accounts`, `/api/demo`, `/api/billing` routes are implemented exactly as requested; `/api/sync-logs` is an additional aggregate history endpoint. All reads and writes authenticate, resolve the persisted workspace, and apply tenant/account filters. Mutations reuse signed CSRF/origin/JSON checks and a per-user 30/15-minute limiter. Strict body/query schemas bound pagination (limit 100, page 1,000), text filters and billing date ranges (366 days). Literal regex search is escaped. No raw database or parser error is returned.

The Stitch-derived `ControlRoomLayout` provides responsive navigation; reusable table/badge/feedback/dialog primitives support account create/edit/archive, explicit demo initialization, source filters, activity and history. Account detail exposes archived history and a bounded daily billing series. CSV upload has genuine file reading, validation, preview, indeterminate progress and transactional completion states; no simulated upload controls are carried into runtime. A direct target-account lookup supports account links beyond the first 100 selector options. Account expenditure and ledger series come from backend aggregation; loading totals show a placeholder. Route-level lazy loading keeps the chart library out of initial authentication/public bundles.

See [full API reference](API.md) and [Stitch provenance](design/STITCH_USAGE.md). The immutable-source/daily-aggregate/insert-only policy is deliberate; credit adjustments, cost corrections, currency conversion, streaming large-file uploads, live connectors, durable job queues and global scheduling coordination remain outside the implemented scope.

## Phase 4 analytics architecture

`controllers/analytics.controller.js` validates requests, delegates calculations and formats JSON or CSV. `validators/analytics.validator.js` owns strict filter/group/date/pagination schemas. The dedicated `services/analytics/` module separates MongoDB scope/pipelines, pure response calculations, forecast methodology and export behavior. `utils/analytics-dates.js` owns UTC intervals and bucket boundaries; `utils/analytics-money.js` owns safe integer checks and BigInt rational rounding. Existing `CostRecord` is the single financial collection; no schema migration or speculative index was added.

```mermaid
flowchart LR
  URL[Shareable URL filters] --> Query[Abortable API query]
  Query --> Route[Auth and workspace middleware]
  Route --> Validation[Strict analytics validation]
  Validation --> Scope[Workspace-scoped account lookup]
  Scope --> Facets[Scoped CostRecord aggregation facets]
  Facets --> Calculations[Exact cents and coverage shaping]
  Calculations --> Charts[React and Recharts]
  Facets --> Forecast[Coverage-gated seven-day forecast]
  Scope --> Export[Bounded escaped CSV export]
```

`GET /api/analytics/explorer` avoids repeated frontend requests by producing summary, trends, all seven breakdowns, comparison and heatmap in one pipeline; specialized routes select fewer facets. Every route reuses persisted-session authentication and server-owned workspace authorization, applies per-user request limits and returns `Cache-Control: no-store`. Analytics are read-only; existing CSRF-protected writes remain unchanged. Explicit foreign account IDs fail with 404 and unknown workspace query arguments fail validation.

The accounts/date `$match` precedes all facets. Provider identity comes from the authorized account metadata and avoids a per-record lookup/N+1 pattern. Exact service/region/tag filters, source and archived inclusion apply across facets. Daily account observations preserve missing versus zero, while MongoDB `$dateTrunc` supplies UTC daily/weekly/monthly series. Seven dimensions, Top-N/Other and provider/service variance preserve integer-cent reconciliation. Unsafe totals, excessive category/bucket cardinality, invalid ranges and oversized exports fail with bounded errors.

Forecasting is isolated behind `forecastFromObservations(result, scope)` so later methods can reuse normalized observations. Version 1 requires every expected account on seven recent completed days and all elapsed month days, excludes partial today from inputs, and estimates full today plus future days exactly once. Record presence is a proxy for coverage; no provider completeness, confidence interval or accuracy guarantee is claimed. The previous full calendar month is a separate observed reference.

Frontend `AnalyticsPage` has workspace and investigation modes and `ForecastPage` renders actual/estimate data plus methodology. Reusable controls and chart primitives preserve existing Control Room tokens, scoped light/dark compatibility, accessible labels and narrow-screen sizing. Filters live in URL parameters; the existing query hook aborts obsolete requests. All financial values come from the API; charts perform only display geometry. Export uses authenticated fetch with explicit error feedback.

The complete methodology, response semantics, query/export bounds, independent examples and actual execution-plan/latency results are in [ANALYTICS_METHODOLOGY.md](ANALYTICS_METHODOLOGY.md). Existing workspace/account/date indexes served both the 2,520-row demo and 63,000-row generated benchmark. No cache, materialized aggregation or production throughput claim is introduced.

## Phase 5 budget management and alerts architecture

Phase 5 introduces three workspace-scoped Mongoose models initialized alongside existing models in `server/src/server.js`:

| Model          | Purpose                                                                                                                                    | Key indexes                                                                                                     |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| `Budget`       | Recurring monthly USD budget definition, strict plain `scope`, `thresholdsBps`, `startMonth`, `archivedAt` lifecycle flag, `createdBy`.    | `{ workspaceId: 1, archivedAt: 1, createdAt: -1, _id: -1 }`, `{ workspaceId: 1, startMonth: 1, archivedAt: 1 }` |
| `BudgetPeriod` | Historical monthly snapshot preserving configured `name`, `amountMinor`, `scope`, `thresholdsBps`, metrics, forecast risk, and `closedAt`. | Unique `{ workspaceId: 1, budgetId: 1, periodKey: 1 }`, `{ workspaceId: 1, periodKey: -1, updatedAt: -1 }`      |
| `BudgetAlert`  | Immutable threshold-crossing events with trigger-time spend/limit/utilization, message, and shared-workspace `readAt`/`readBy`.            | Unique `{ workspaceId: 1, budgetId: 1, periodKey: 1, thresholdBasisPoints: 1 }`, unread & budget indexes        |

`services/budget-evaluation.service.js` evaluates active budgets in bounded batches (`20` budgets per MongoDB `$facet` aggregation) directly over `CostRecord`, reusing Phase 4's `observationDays` and `forecastFromObservations` without internal HTTP calls or raw-record loading. Exact BigInt integer arithmetic evaluates thresholds and statuses (`NO_DATA`, `ON_TRACK`, `WARNING`, `REACHED`, `EXCEEDED`), keeping `forecastRisk` (`ON_TRACK`, `PROJECTED_EXCEEDED`, `UNAVAILABLE`) strictly separate.

Alert creation uses atomic `updateOne(..., { $setOnInsert }, { upsert: true })` backed by the unique index so concurrent evaluations, restarts, demo re-initializations, sync retries, and duplicate CSV uploads cannot create duplicate notifications.

`synchronization.service.js` triggers `evaluateWorkspaceBudgetsSafe(workspaceId, { reason: syncType })` immediately after billing transactions commit (covering manual demo sync, scheduled demo sync, `initializeDemo`, and CSV imports). Evaluation failures are logged cleanly as structured JSON and never mark committed billing syncs as failed. See [BUDGET_METHODOLOGY.md](BUDGET_METHODOLOGY.md).

## Phase 6 statistical anomaly detection architecture

Phase 6 introduces the workspace-scoped `Anomaly` model initialized in `server/src/server.js`, with unique canonical identity `{ workspaceId: 1, cloudAccountId: 1, service: 1, evaluatedDate: 1 }` plus list/summary indexes `{ workspaceId: 1, evaluatedDate: -1, _id: -1 }` and `{ workspaceId: 1, status: 1, severity: 1, evaluatedDate: -1 }`.

- `server/src/utils/anomaly.js` implements versioned `rolling-median-mad-v1` using exact half-cent integer medians, MAD, modified z-score with deterministic zero-variance fallback, null relative increase on zero baseline, monotonic monetary severity bands (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`), and deterministic non-causal explanations.
- `server/src/services/anomaly-detection.service.js` aggregates bounded daily `(cloudAccountId, service, date)` totals directly in MongoDB (excluding incomplete current UTC day), computes regional/tag contribution breakdowns only for detected anomalies, persists via concurrency-safe atomic upserts preserving `originalEvidence` and user lifecycle status, and guards against overlapping workspace evaluations (`409 EVALUATION_BUSY`).
- Post-commit billing hooks in `synchronization.service.js` trigger bounded reevaluation over affected complete dates (`<= 30` days auto, `<= 90` days manual); `demo-sync.job.js` runs previous-UTC-day rollover detection for touched workspaces when enabled. Failures never roll back committed billing writes. See [ANOMALY_METHODOLOGY.md](ANOMALY_METHODOLOGY.md).

## Phase 7 resource optimization and FinOps Advisor architecture

Phase 7 introduces three workspace-scoped Mongoose models initialized in `server/src/server.js`:

- **`CloudResource`**: normalized inventory (`COMPUTE_INSTANCE`, `BLOCK_STORAGE`) with unique `{ workspaceId, cloudAccountId, externalResourceId }`.
- **`ResourceUtilization`**: daily UTC aggregates with nullable CPU/memory basis points and network bytes, keyed by unique `{ workspaceId, cloudResourceId, observationDate }`.
- **`OptimizationRecommendation`**: deduplicated rule outputs keyed by unique `{ workspaceId, cloudResourceId, ruleId }`, preserving `originalEvidence`, user lifecycle state, `recurredAfterApplied`, and `mutuallyExclusiveGroup` / `includedInSavingsTotal`.

`server/src/utils/optimization.js` houses the pure deterministic rules (`idle-compute-v1`, `compute-rightsizing-v1`, `unattached-storage-v1`) and versioned `simulated-sku-catalog-v1`. `optimization.service.js` loads telemetry in one batched query (no N+1) and runs non-fatal post-commit evaluation after resource demo initialization and imports. `advisor.service.js` is a read-only deterministic aggregator over Phases 4–7 returning separated monetary impacts without persisting duplicate records or calling an LLM. See [OPTIMIZATION_METHODOLOGY.md](OPTIMIZATION_METHODOLOGY.md).

## Phase 8 unified dashboard & consolidation architecture

`GET /api/dashboard/overview` (`routes/dashboard.routes.js`, `controllers/dashboard.controller.js`, `services/dashboard.service.js`) composes Phases 4–7 in-process using bounded `Promise.allSettled` calls with per-module availability flags and zero duplicate metrics collection or cache infrastructure. `POST /api/dashboard/onboarding/sample-budget` provides idempotent, CSRF-protected sample guardrail creation for first-run onboarding.

On the frontend, `/dashboard` now renders inside the grouped `ControlRoomLayout` shell alongside all 12 supported FinOps routes, preserving all existing deep links and auth/logout contracts. `DashboardPage` answers spend, forecast, budget, anomaly, and optimization status in one view and offers a resumable `DemoOnboarding` flow for empty workspaces. See [DASHBOARD_INTEGRATION.md](DASHBOARD_INTEGRATION.md).

## Phase 9 hardening & production-readiness updates

- **Security headers**: Helmet configured with strict CSP (`default-src 'self'`, `font-src 'self' data:`, `connect-src 'self'`, `frame-ancestors 'none'`, `object-src 'none'`, `style-src 'self' 'unsafe-inline'` for Recharts/React inline styling, prod-only `upgrade-insecure-requests`), `X-Frame-Options: DENY`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, and prod-only HSTS.
- **Deployment options**: `TRUST_PROXY` (`false` or integer `1`–`5`, rejects wildcard `true`), `SERVE_CLIENT` (`true` enables same-origin `client/dist` SPA fallback while keeping unknown `/api/*` returning JSON `404`), and `GET /api/health/ready` (`200`/`503` DB readiness probe).
- **Concurrency & consistency**: `Budget.onboardingKey` with unique partial index `{ workspaceId: 1, onboardingKey: 1 }` prevents duplicate sample budgets under concurrent requests; `advisor.service.js` enforces live `CloudResource` freshness/archived checks matching `getRecommendationsSummary`; dashboard active anomaly/recommendation lists filter active statuses in MongoDB and rank budget `attentionItems` by risk/status severity.
- **Error mapping**: `errorHandler` maps escaped Mongoose `CastError`, `ValidationError`, and duplicate-key `11000` errors to safe `400`/`409` envelopes without leaking internals. See [SECURITY.md](SECURITY.md) and [PRODUCTION_READINESS.md](PRODUCTION_READINESS.md).

## Phase 10 final implemented architecture diagrams

### System architecture

```mermaid
flowchart TB
  User["Browser User"] --> UI["React 19 + Vite 8 + Recharts 3"]
  UI --> API["Express 5 API"]
  API --> Sec["Helmet CSP + CORS + CSRF + Auth + Ownership"]
  Sec --> Billing["Billing & Sync"]
  Sec --> Analytics["Analytics & Export"]
  Sec --> Forecast["Forecast (7d Run-Rate)"]
  Sec --> Budgets["Budgets & Alerts"]
  Sec --> Anomalies["Anomaly Detection (MAD)"]
  Sec --> Opt["Resource Optimization"]
  Sec --> Advisor["Deterministic Advisor"]
  Sec --> Dash["Executive Dashboard"]
  Billing --> DB[("MongoDB 8 Replica Set")]
  Analytics --> DB
  Forecast --> DB
  Budgets --> DB
  Anomalies --> DB
  Opt --> DB
  Advisor --> DB
  Dash --> DB
```

### Runtime deployment architecture (single-origin)

```mermaid
flowchart LR
  Client["Evaluator Browser"] -->|HTTPS| Proxy["Render TLS Reverse Proxy (1 hop)"]
  Proxy -->|TRUST_PROXY=1| App["Express 5 Node 24 LTS (1 instance)"]
  App -->|SERVE_CLIENT=true| Static["Compiled client/dist SPA"]
  App -->|/api/* JSON| Api["REST Controllers + Services"]
  App -->|/api/health/ready| Ready["DB Readiness Probe"]
  Api -->|TLS SRV| Atlas[("MongoDB Atlas M0 Replica Set")]
```

### Billing synchronization & post-commit evaluation flow

```mermaid
flowchart LR
  In["Demo Sync or CSV Upload"] --> Lease["Acquire 5-min Sync Lease"]
  Lease --> Tx["MongoDB Transaction: CostRecord + SyncLog"]
  Tx --> Commit["Committed (append-only)"]
  Commit -->|Non-fatal| BudgetEval["evaluateWorkspaceBudgetsSafe → BudgetPeriod + BudgetAlert"]
  Commit -->|Non-fatal| AnomEval["detectWorkspaceAnomaliesSafe → Anomaly"]
  BudgetEval --> DashView["Executive Dashboard & Alerts"]
  AnomEval --> DashView
```

### Resource optimization & FinOps Advisor flow

```mermaid
flowchart LR
  Inv["CloudResource Inventory"] --> Eval["evaluateWorkspaceOptimizations"]
  Util["ResourceUtilization (14d UTC)"] --> Eval
  Eval --> Rules["idle-compute-v1 · compute-rightsizing-v1 · unattached-storage-v1"]
  Rules --> Dedup["Overlap Precedence (includedInSavingsTotal)"]
  Dedup --> Recs["OptimizationRecommendation (unique resource+rule)"]
  Recs -->|Live 7d freshness check| Adv["FinOps Advisor (separate impact types)"]
  BudgetsRef["BudgetPeriod"] --> Adv
  AnomRef["Anomaly"] --> Adv
  AllocRef["Unallocated Spend"] --> Adv
```
