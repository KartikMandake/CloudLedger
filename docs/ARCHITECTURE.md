# Architecture

## Scope and boundaries

Phase 1 establishes a modular JavaScript MERN monorepo. Only API health and the React shell are implemented. Everything described below as proposed is a design proposal, not an available feature or existing database schema.

```mermaid
flowchart LR
  Browser[React shell] --> Client[Reusable fetch client]
  Client --> Proxy[Vite proxy in development]
  Proxy --> API[Express middleware and routes]
  API --> Controller[Health controller]
  Controller --> State[Mongoose connection state]
  Startup[Server startup] --> Mongo[(MongoDB)]
```

## Decisions

| Decision                                          | Reason and consequence                                                                                                                                                        |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| npm workspaces, one lockfile                      | One install and shared tooling, separate client/server boundaries; no additional monorepo framework required.                                                                 |
| ES modules and JavaScript                         | Consistent Node/Vite syntax with low setup overhead. TypeScript can be considered later if assessment scope permits.                                                          |
| App factory separate from process bootstrap       | HTTP tests do not need MongoDB or a listening development server. Process bootstrap owns configuration, database connection, signals, and port errors.                        |
| Connect before listen                             | Misconfigured MongoDB prevents misleading startup success. Runtime database loss appears in health's database field.                                                          |
| Express 5                                         | Current maintained major; async route failures can reach centralized error middleware.                                                                                        |
| Tailwind 4 via Vite plugin                        | Official integration; no unnecessary PostCSS configuration.                                                                                                                   |
| Native fetch client                               | Avoid an extra HTTP library; one API prefix, consistent error handling, timeout and request cancellation. JSON callers must serialize bodies and set Content-Type explicitly. |
| React Router shell                                | Shared layout and explicit unknown-route page; production hosting needs SPA fallback.                                                                                         |
| Local hook state                                  | Health state has one consumer; context is reserved rather than introducing unnecessary global state.                                                                          |
| No dashboard or domain models yet                 | Prevents premature business assumptions. Recharts is installed for later features but no invented cost chart is rendered.                                                     |
| Database-backed startup, database-free HTTP tests | Fast deterministic contract tests, with separate real MongoDB integration and browser checks.                                                                                 |
| Exact-origin CORS and Helmet                      | Baseline browser security headers. CORS is browser policy, not authentication or authorization.                                                                               |
| Sanitized error logging and bounded JSON          | Prevent raw driver errors/URIs from appearing in logs and limit request body memory use.                                                                                      |

Dependency major versions are chosen for compatible maintained lines; npm registry versions are resolved into the lockfile. Node 24 LTS is the project target. The machine used for initial verification has Node 26.4.0; CI is configured to check Node 24, but a remote CI result is not claimed.

Tooling references: [Vite setup and runtime requirements](https://vite.dev/guide/), [Tailwind's official Vite integration](https://tailwindcss.com/docs/installation/using-vite), and [Express version support](https://expressjs.com/en/support/).

## Backend responsibilities

- `config`: environment validation, MongoDB lifecycle and connection state.
- `routes`: HTTP paths and middleware composition.
- `controllers`: translate HTTP requests into service calls and standard responses.
- `services`: future business rules and orchestration, independent of HTTP.
- `models`: future Mongoose schemas, indexes and persistence constraints.
- `validators`: future request validation rules before controllers.
- `middleware`: shared request processing, not-found handling and error serialization.
- `utils`: response envelope and application errors.
- `jobs`: future scheduled ingestion, anomaly scans, forecasting and budget checks.
- `tests`: HTTP contract/configuration tests and isolated database integration tests.

Route flow: Helmet → CORS → path-only request logging → bounded JSON parsing → API router → not-found handler → error handler. No auth, provider integration, scheduled job, rate limiter, or business endpoint exists yet. Before exposing authenticated features, implement tenant authorization, request validation, abuse controls and appropriate operational monitoring.

## Frontend responsibilities

- `components`: reusable UI, including the API health panel.
- `pages`: route-level views.
- `layouts`: navigation, main content and footer.
- `hooks`: loading, cancellation and lifecycle behavior.
- `context`: reserved for genuinely shared application state.
- `services`: HTTP client and endpoint-specific functions.
- `utils`: reserved for pure helpers such as currency/date formatting.
- `assets`: reserved for local static assets.

The browser calls `/api/health` through Vite's development proxy and reports real success or failure. No secrets are stored in client configuration. Client bundles and server processes are separately deployable in future; no hosting platform is selected.

## Proposed data entities

All tenant-scoped queries must eventually include `organizationId`; references alone do not enforce authorization. Proposed indexes are starting points to validate against real access patterns. All timestamps should be stored in UTC.

| Entity         | Proposed core fields                                                                                                        | Relationships and likely indexes                                                                                                                         |
| -------------- | --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| User           | email, passwordHash or external identity, displayName, timestamps                                                           | Unique normalized email; credential design depends on auth decision. Never return passwordHash.                                                          |
| Organization   | name, defaultCurrency, timezone                                                                                             | Root tenant boundary.                                                                                                                                    |
| Membership     | organizationId, userId, role                                                                                                | Unique organizationId + userId; roles require explicit access rules.                                                                                     |
| CloudAccount   | organizationId, provider, externalAccountId, displayName, connectionStatus, secretReference                                 | Unique organizationId + provider + externalAccountId; secret-manager reference only.                                                                     |
| CostRecord     | organizationId, cloudAccountId, providerRecordId, usageStart, usageEnd, service, region, resourceId, amount, currency, tags | Tenant/account/date index; unique source identity for idempotent imports. Use Decimal128 or documented integer minor units, never floating-point totals. |
| Resource       | organizationId, cloudAccountId, externalResourceId, type, region, tags, observedAt, utilizationSummary                      | Unique tenant/account/externalResourceId; utilization may need separate time-series storage.                                                             |
| Budget         | organizationId, name, amount, currency, period, scope, thresholds, notificationSettings                                     | Tenant/period index; enforce valid intervals and nonnegative limits.                                                                                     |
| Anomaly        | organizationId, cloudAccountId, detectedAt, timeWindow, actualCost, expectedCost, severity, status, detectorVersion         | Tenant/detectedAt/status index; link supporting cost scope.                                                                                              |
| Recommendation | organizationId, resourceId, type, explanation, estimatedSavings, currency, status, evidence, generatedAt                    | Tenant/status/generatedAt index; no automatic destructive cloud actions.                                                                                 |
| Forecast       | organizationId, scope, generatedAt, horizon, modelVersion, predictedPoints, interval                                        | Tenant/scope/generatedAt index; explicit uncertainty and currency.                                                                                       |
| Alert          | organizationId, recipientId, sourceType, sourceId, channel, status, createdAt, deliveredAt                                  | Tenant/status/time index; idempotency key for delivery.                                                                                                  |
| IngestionRun   | organizationId, cloudAccountId, source, timeRange, cursor, status, counts, startedAt, finishedAt                            | Tenant/account/time index; checkpoint retries and safe error metadata.                                                                                   |

Retention, encryption at rest, schema validation, index rollout, deletion policy and cross-currency conversion remain decisions for future phases. Source billing amounts must be preserved alongside any converted amount and exchange-rate date.

## Proposed workflows

1. User signs in, selects an organization, and is authorized through a membership.
2. An authorized administrator registers a cloud account using the agreed provider access method. Store only a secret reference, check permissions, then enqueue ingestion.
3. Ingestion normalizes billing data with currency, account, time range and tags, performs idempotent writes, and records import outcomes and checkpoints.
4. Spend views aggregate tenant-filtered data by date/provider/service, explicitly showing data freshness and billing lag.
5. Budget jobs compare comparable currency/period totals against thresholds and create deduplicated alerts.
6. Anomaly detection compares observed spending with a documented baseline and records evidence; users review and resolve findings.
7. Resource analysis produces reviewable optimization recommendations with savings estimates and assumptions. Users choose actions; Phase 1 has no cloud write access.
8. Forecasting records model version, input cutoff, prediction horizon and uncertainty, rather than presenting predictions as facts.

## Proposed future API

These endpoints are **not implemented**. All except auth and public health require authentication and tenant authorization. Use the existing success/error envelope, pagination and consistent validation errors. Confirm versioning before introducing domain routes.

| Area            | Candidate endpoints                                                                                                              |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Identity        | `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`                                   |
| Organizations   | `GET/POST /api/organizations`, `GET /api/organizations/:organizationId`, membership routes after role design                     |
| Accounts        | `GET/POST /api/organizations/:organizationId/cloud-accounts`, `GET/DELETE /api/organizations/:organizationId/cloud-accounts/:id` |
| Ingestion       | `POST /api/organizations/:organizationId/cloud-accounts/:id/sync`, `GET /api/organizations/:organizationId/ingestion-runs`       |
| Costs           | `GET /api/organizations/:organizationId/costs/summary`, `/costs/trends`, `/costs/breakdown`                                      |
| Budgets         | `GET/POST /api/organizations/:organizationId/budgets`, `GET/PATCH/DELETE /api/organizations/:organizationId/budgets/:id`         |
| Anomalies       | `GET /api/organizations/:organizationId/anomalies`, `PATCH /api/organizations/:organizationId/anomalies/:id`                     |
| Resources       | `GET /api/organizations/:organizationId/resources`                                                                               |
| Recommendations | `GET /api/organizations/:organizationId/recommendations`, `PATCH /api/organizations/:organizationId/recommendations/:id`         |
| Forecasts       | `GET /api/organizations/:organizationId/forecasts`                                                                               |
| Alerts          | `GET /api/organizations/:organizationId/alerts`, `PATCH /api/organizations/:organizationId/alerts/:id`                           |

Cost queries need bounded date ranges, UTC boundaries, currency filters and cursor pagination where relevant. Import/recommendation execution endpoints will need explicit permission and idempotency decisions. Add readiness separately if deployment requires database-gated load-balancer checks.

## Phase boundary

Phase 2 starts only after scope is supplied. Authentication, RBAC, domain schemas, cloud connectors, dashboards, forecasting, alerts, and optimization logic remain proposed work.
