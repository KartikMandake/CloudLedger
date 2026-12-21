# Architecture

## Implemented scope

Phases 1 and 2 provide the MERN foundation, public overview/health endpoint, authentication and a private dashboard shell. Authentication screens originate from real Stitch exports created after the user delegated design work. Billing ingestion, cost visualization, budgeting, anomaly detection, recommendations and forecasting remain proposals.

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
| jobs        | Reserved for later ingestion/analysis scheduling                                  |
| tests       | Unit/HTTP contracts, real database integration and browser workflows              |

Middleware order is Helmet → credentialed exact-origin CORS → path-only logging → bounded JSON → cookie parsing → public API → auth/workspace router → not-found → centralized errors. The auth router applies no-store headers, IP limits, CSRF checks and strict validation before credential services. Protected reads verify JWT/session and authorize the workspace before serializing data.

## Implemented data model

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

## Current workflows and routes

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

| Entity         | Proposed fields                                                                                               | Likely constraints/access patterns                                                         |
| -------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Membership     | workspaceId, userId, role                                                                                     | Unique workspace/user if collaboration is added                                            |
| CloudAccount   | workspaceId, provider, externalAccountId, connectionStatus, secretReference                                   | Unique workspace/provider/external account; secrets referenced from a secret manager       |
| CostRecord     | workspaceId, cloudAccountId, sourceRecordId, usage range, service, region, resourceId, amount, currency, tags | Idempotent source identity; tenant/account/date indexes; Decimal128 or integer minor units |
| Resource       | workspaceId, cloudAccountId, externalResourceId, type, region, utilization, observedAt                        | Unique tenant/account/resource; consider separate time-series utilization                  |
| Budget         | workspaceId, name, amount, currency, period, scope, thresholds                                                | Tenant/period index; comparable currencies and valid intervals                             |
| Anomaly        | workspaceId, account, timeWindow, expected/actual cost, evidence, severity, status, detectorVersion           | Tenant/time/status index; explainable evidence                                             |
| Recommendation | workspaceId, resourceId, type, explanation, estimatedSavings, currency, status                                | Reviewable assumptions; no automatic destructive cloud action                              |
| Forecast       | workspaceId, scope, generatedAt, horizon, modelVersion, predictions, interval                                 | Input cutoff and uncertainty preserved                                                     |
| Alert          | workspaceId, recipientId, sourceType/sourceId, channel, status, delivery timestamps                           | Deduplicated delivery and retry policy                                                     |
| IngestionRun   | workspaceId, account, source, timeRange, cursor, status, counts, timestamps                                   | Idempotent checkpoints and safe failure metadata                                           |

Proposed workflow: authorize account onboarding → validate provider read permissions → ingest/normalize/idempotently persist costs → aggregate with freshness → evaluate budgets/anomalies → deliver deduplicated alerts → produce reviewable resource recommendations and forecasts with uncertainty. No step beyond authentication/workspace establishment is implemented yet. Preserve UTC timestamps, source currency and any conversion rate/date; never sum incompatible currencies silently.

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

Node 24 is the recommended LTS target and configured CI version. Local execution uses Node 26.4.0/npm 11.17.0; remote CI/deployment results are not claimed. GitHub Actions checks lint, formatting, fast tests, integration, build and browser behavior. Limitations: process-local rate limiting, single-owner workspaces, no email verification/reset/MFA, no session refresh, and no cloud/billing functionality. Phase 3 remains unstarted.
