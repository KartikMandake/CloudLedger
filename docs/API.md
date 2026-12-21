# API reference

Phases 3–4 preserve the Phase 1/2 API and add the billing and analytics endpoints below. All billing/analytics routes require the existing HTTP-only session cookie, a live AuthSession and authorized Workspace. Every query/write is scoped by the server-resolved workspace. A foreign account ID returns 404. Account IDs must be 24-character hex ObjectIds.

Success envelope: `{ "success": true, "message": "...", "data": ... }`. Errors retain `{ "success": false, "message": "...", "data": null, "error": { "code": "...", "fields": {} } }`; fields appear only where relevant. Financial values are safe integer USD cents. Authentication cookies and CSRF behavior are described in README.

## Authentication and request protection

Use `GET /api/auth/csrf`, retain cookies, and send the returned `csrfToken` as `X-CSRF-Token` on every mutation. The exact allowed `Origin` and `Content-Type: application/json` are required. The frontend client handles this automatically, including one retry after CSRF rejection. Billing writes have a per-user 30-request/15-minute in-memory limit; 429 responses include Retry-After. Downloads are authenticated GETs with no CSRF requirement. Authenticated responses use no-store caching.

The unchanged auth endpoints are `POST /api/auth/register`, `/login`, `/logout`, `GET /api/auth/me` and `GET /api/workspaces/current`. `GET /api/health` remains public liveness.

## Cloud accounts

| Endpoint                                | Request and result                                                                  |
| --------------------------------------- | ----------------------------------------------------------------------------------- |
| `GET /api/cloud-accounts`               | Paginated `{ items, pagination }` with authoritative current-month cost per account |
| `POST /api/cloud-accounts`              | `{ accountName, provider, sourceType }` → HTTP 201 `{ account }`                    |
| `GET /api/cloud-accounts/:id`           | `{ account }`, including archived accounts                                          |
| `PATCH /api/cloud-accounts/:id`         | `{ accountName }` only → `{ account }`                                              |
| `POST /api/cloud-accounts/:id/archive`  | JSON `{}` → `{ account }`; idempotent and preserves all cost/history documents      |
| `POST /api/cloud-accounts/:id/sync`     | JSON `{}` → `{ log }`; demo accounts only, synchronous bounded operation            |
| `GET /api/cloud-accounts/:id/sync-logs` | Account-scoped paginated history                                                    |

Providers: `AWS`, `AZURE`, `GCP`. Source types: `DEMO`, `CSV`. Name length: 2–80, trimmed, no control characters. Provider/source/workspace/status fields cannot be changed through PATCH. No credentials are accepted. Account creation alone does not generate charges; choose Sync or import a file.

List filters: `provider`, `sourceType`, `status` (`ALL`, `READY`, `SYNCING`, `ERROR`, `ARCHIVED`), literal `search` against account name, `page`, `limit`. Default status includes archived sources, so archival never hides their existence. Current month is the server's UTC calendar month. `monthlyCostAmountMinor` is calculated from persisted records, not cached UI totals. DTO fields include `id`, accountName, provider, sourceType, status, lastSyncAt, createdAt, updatedAt, monthlyCostAmountMinor and currency. Private seeds/leases are excluded.

## Demo initialization and synchronization

`POST /api/demo/initialize` with JSON `{}` creates/reuses one designated demo account per provider and sequentially synchronizes them. The result contains `{ results, recordsInserted, complete }`. Results distinguish per-provider success, failure/busy and preserved archived accounts. HTTP 200 means orchestration finished; inspect `complete` and each result. An archived default demo is never resurrected. Custom demo accounts can be created separately.

First initialization: 2,520 records over 90 inclusive UTC days through today: AWS 1,080; Azure 720; GCP 720. Repeating on the same day inserts zero records. A later day adds its 28 records, while older persisted history is retained. All records carry `sourceType: DEMO`; the UI explicitly labels synthetic amounts.

`GET /api/sync-logs` is an additional workspace-wide endpoint needed for the Synchronization History screen. Filters: provider, sourceType, status (`RUNNING`, `SUCCEEDED`, `FAILED`), cloudAccountId, page and limit. Per-account history uses the same filters with the path account authoritative. Results contain `{ items, pagination }`.

Log DTOs include id, cloudAccountId, accountName, provider, sourceType, syncType (`DEMO_MANUAL`, `DEMO_SCHEDULED`, `CSV_IMPORT`), status, startedAt, completedAt, recordsProcessed/Inserted/Updated/Skipped, safe errorSummary and canRetry. `recordsUpdated` is always zero in Phase 3 because existing costs are never overwritten. Counts for successful jobs obey processed = inserted + skipped. Failed jobs report attempted rows when parsing completed, zero committed inserts, and a sanitized summary. No uploaded file contents, filenames, credentials or raw errors are logged. Retry for failed demo jobs calls the normal account sync endpoint; failed CSV jobs require another preview/import.

## CSV preview and confirmation

`POST /api/billing/import/preview` and `POST /api/billing/import/confirm` share this JSON request:

```json
{
  "cloudAccountId": "<your CSV account ObjectId>",
  "filename": "billing.csv",
  "contentType": "text/csv",
  "csvText": "date,provider,service,region,cost,currency\n2026-12-21,AWS,EC2,us-east-1,12.34,USD\n"
}
```

The date is illustrative; use a valid date no later than the server's UTC today. JSON transports the bounded UTF-8 CSV payload so the existing JSON-only CSRF contract remains intact; multipart upload is not implemented. Files are never written to disk or retained as upload blobs.

Limits: 256 KiB of UTF-8 text, 1–1,000 data rows, maximum parser record size 8,192 characters. The existing Express 1 MiB JSON body limit remains unchanged. Filenames must end in `.csv`. Accepted file MIME metadata: text/csv, application/csv, application/vnd.ms-excel, text/plain, or empty; parsing/content validation remains authoritative. Malformed quotes/column counts, null/binary/replacement text, duplicate/missing/unknown headers and over-limit data are rejected.

Required columns: date, provider, service, region, cost, currency. Optional: resourceId, project, environment, team. Dates are exact YYYY-MM-DD UTC days from 2000-01-01 through today. Currency must be USD; provider must equal the target account. Costs use plain non-negative decimals, at most two fractional and ten whole digits (maximum $9,999,999,999.99). Exponents, thousands separators, negatives and extra fractional precision are rejected. Text is trimmed and bounded; control characters are rejected.

Each CSV row must already be a **daily aggregate** for date + service + region + resourceId + project + environment + team within the account. Dimensions are case-sensitive. Missing optional fields normalize to empty strings. Do not upload raw provider invoice line items that require summation first.

Preview returns:

- `canConfirm` and summary: totalRows, recordsToInsert, recordsToSkip, duplicatesInFile, invalidRows and conflicts.
- `rows`: first 50 normalized unique valid rows, logical CSV row number (header is row 1), costAmountMinor and NEW/UNCHANGED/CONFLICT status.
- `errors`: all row-specific `{ row, field, message }` errors; invalid rows appear here even when absent from the normalized table.
- `columns`, `previewLimit`.

Identical identity/amount rows are skipped. Different amounts for the same identity are conflicts, never updates. Any invalid/conflicting row blocks the whole import. Preview performs no billing write and creates no reservation. Confirmation resubmits the original upload and executes the **same parser/validator again**, then rechecks existing identities inside the write transaction. A changed file or intervening import cannot cause a silent overwrite. No preview token or server-side file cache is needed.

Confirmation returns `{ log }`. A transaction writes all new rows, marks the account's successful sync and finalizes the log together. Invalid/conflicting confirmation returns 422 `IMPORT_INVALID`, leaves billing unchanged, releases the lease and records a safe failed event. Refresh preview to obtain current row details. If a client times out, check history before retrying; work may have committed, and repeating identical rows remains idempotent.

## Templates and billing queries

- `GET /api/billing/import/template`: downloadable header-only CSV.
- `GET /api/billing/import/template?sample=true&provider=AWS`: provider-aware representative sample (AZURE/GCP also supported), dated to current UTC day. Generated cells use formula-injection-safe escaping.
- Static examples are in `docs/samples/`; the sample is synthetic test input, not an actual invoice.
- `GET /api/billing/records`: `{ items, pagination, currency, totalCostAmountMinor, dailyTotals, range }`.

Billing filters: cloudAccountId, provider, sourceType, from, to, exact service, exact region, literal search across service/region/resourceId, page, limit. Default range is the last 90 UTC days; a custom range may span at most 366 inclusive days. Archived account records remain queryable. Account/provider scope is resolved before cost queries. Daily and overall sums are checked against JavaScript's safe-integer range; overflow returns an explicit error rather than an inaccurate amount.

Pagination defaults to page 1 / limit 25. Limit is 1–100; page is 1–1,000. Accounts sort by createdAt/id descending, records by date/id descending, logs by startedAt/id descending. Total and page counts accompany responses. Totals and daily series cover all matching records, not only the returned page.

## Common errors

| Status/code                                                             | Meaning                                                                   |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| 400 VALIDATION_ERROR / INVALID_QUERY                                    | Invalid strict body schema or query filters                               |
| 400 INVALID_ACCOUNT_ID / INVALID_DATE_RANGE                             | Malformed ID or invalid/unbounded dates                                   |
| 400 INVALID_CSV / INVALID_COLUMNS / ROW_LIMIT / INVALID_FILE_TYPE       | Structural CSV or upload metadata rejected                                |
| 401 UNAUTHENTICATED                                                     | Missing, expired or revoked session                                       |
| 403 CSRF_INVALID / WORKSPACE_FORBIDDEN                                  | Invalid mutation protection or membership scope                           |
| 404 ACCOUNT_NOT_FOUND                                                   | Missing or foreign account                                                |
| 409 ACCOUNT_ARCHIVED / SOURCE_MISMATCH / SYNC_BUSY / SYNC_LEASE_EXPIRED | Operation incompatible with current source/account/lease state            |
| 413 FILE_TOO_LARGE / PAYLOAD_TOO_LARGE                                  | CSV or JSON body exceeds its bound                                        |
| 422 IMPORT_INVALID / AMOUNT_OVERFLOW                                    | Whole import rejected or aggregate exceeds safe range                     |
| 429 RATE_LIMITED                                                        | Wait for Retry-After                                                      |
| 503 SYNC_FAILED                                                         | Sanitized synchronization failure; review history and retry appropriately |

## Analytics — Phase 4

All endpoints below are authenticated, workspace-scoped, no-store GETs. They share strict query validation and a separate per-user limit of 120 requests/minute per application process. No CSRF token is required for these read-only operations; existing mutation protection remains unchanged.

| GET endpoint                | `data` fields / behavior                                                                                                                                                                                                                    |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/api/analytics/summary`    | `meta`, `summary`: selected/prior totals, absolute change, basis-point change, observed daily average, peak day, service/provider/account counts, records, observed/missing/incomplete-account days and current-calendar MTD                |
| `/api/analytics/trends`     | `meta`, `trends`: chronological bucket points, stable series IDs/labels, integer cents, cumulative observed amount and daily coverage                                                                                                       |
| `/api/analytics/breakdown`  | `meta`, `breakdowns[groupBy]`: ranked Top-N/Other, exact total, observed flag, contribution basis points and sorted/paginated full group table                                                                                              |
| `/api/analytics/comparison` | `meta`, `comparison.provider`, `comparison.service`: categorized deltas, largest increases/decreases, exact waterfall, reconciliation and availability                                                                                      |
| `/api/analytics/forecast`   | `meta`, `forecast`: current UTC month, observed/complete-day MTD, partial today, prior full-calendar-month observed total, seven-day window, run rate, remaining estimate, monthly forecast, cumulative points, coverage/method/limitations |
| `/api/analytics/heatmap`    | `meta`, `heatmap.days`: dense UTC dates, nullable observed cents, expected/observed account counts, current-day indicator                                                                                                                   |
| `/api/analytics/explorer`   | Consolidated summary, trends, all seven breakdowns, provider/service comparison and heatmap from one aggregation; no redundant frontend calls for those panels                                                                              |
| `/api/analytics/export`     | CSV attachment on success; standard JSON error on failure. `kind=breakdown` exports all bounded groups; `kind=records` exports up to 5000 filtered records, without database identifiers                                                    |

### Shared query contract

| Argument                                              | Accepted values / semantics                                                                                     |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `preset`                                              | `last7`, `last30` (default), `last90`, `currentMonth`, `previousMonth`, `custom`                                |
| `from`, `to`                                          | Both required only for `preset=custom`; strict inclusive `YYYY-MM-DD`, 2000-01-01 through UTC today, 1–366 days |
| `provider`                                            | `AWS`, `AZURE`, `GCP`                                                                                           |
| `cloudAccountId`                                      | Authorized account ObjectId; foreign/missing ID returns 404                                                     |
| `service`, `region`                                   | Trimmed exact text, case-sensitive; maximum 120/64 characters                                                   |
| `project`, `team`, `environment`                      | Trimmed exact tag text, maximum 80 characters                                                                   |
| `projectMissing`, `teamMissing`, `environmentMissing` | `true` selects empty/missing tags (Unallocated); cannot combine with that tag's value                           |
| `sourceType`                                          | `DEMO`, `CSV`                                                                                                   |
| `excludeArchived`                                     | `false` (default) or `true`; archived history is retained by default                                            |
| `granularity`                                         | `daily` (default), `weekly` (Monday UTC), `monthly`; boundary buckets use selected dates only                   |
| `trendGroupBy`                                        | `provider` (default), `service`                                                                                 |
| `groupBy`                                             | `provider`, `service` (default), `region`, `account`, `project`, `team`, `environment`                          |
| `topN`                                                | Integer 1–20; default 8; remaining categories reconcile into Other                                              |
| `sortBy`, `order`                                     | Table sorting: `amount` (default) or `name`; `desc` (default) or `asc`                                          |
| `page`, `limit`                                       | Table page 1–100 (default 1), size 1–100 (default 25)                                                           |
| `kind`                                                | Export `breakdown` (default) or `records`                                                                       |

Unknown fields, object/array values and invalid enum/range combinations fail with 400. In particular, no `workspaceId` argument is accepted. Text filters use equality, not executable regular expressions. Source and archive filters apply consistently to all financial facets. A filtered account selector can legitimately return no observations when its provider/source combination has no match.

Examples:

```text
GET /api/analytics/explorer?preset=last30&provider=AWS&granularity=weekly&groupBy=service&topN=5
GET /api/analytics/summary?preset=custom&from=2024-02-10&to=2024-02-12&region=us-east-1
GET /api/analytics/breakdown?preset=currentMonth&groupBy=team&projectMissing=true
GET /api/analytics/export?preset=last90&provider=GCP&kind=records
GET /api/analytics/forecast?provider=AWS&excludeArchived=true
```

The forecast horizon is **always the current UTC calendar month**, irrespective of selected-period presets. Provider/account/service/region/tag/source/archive filters still apply. Forecast-specific `month` and `window` fields are authoritative; shared `meta.range` describes the validated selection. The frontend requests `preset=currentMonth` and labels this distinction.

Metadata includes USD/UTC, inclusive selected and previous equal-duration intervals, generation time, potential partial today, coverage caveat, authorized account labels and whether matching scope contains demo sources. Amounts are nullable safe-integer cents; percentage values are integer basis points (10000 = 100%). An empty/zero prior total has no percentage change. `trends.points[].series0` etc. use safe stable IDs with separately returned labels; user-supplied labels never become dynamic object property names.

Missing dates have null amounts. Observed zero records retain zero. The observed daily average divides by observed billing days, not the selected-day count. Forecasts return `available=false`, `status=INSUFFICIENT_COVERAGE` and null projections unless seven recent completed UTC days and every elapsed month day have observations for expected filtered accounts. Actual MTD includes separately identified partial today; the model uses completed-day MTD and estimates full today once. No confidence intervals are returned.

Additional limits: 1000 selected accounts, 1000 groups per dimension, 5000 trend bucket/category cells, 20000 daily account cells per facet, 15-second aggregation budget. Exceeding complexity/record export bounds returns 422 `ANALYTICS_LIMIT` / `EXPORT_LIMIT`; unsafe financial totals return 422 `AMOUNT_OVERFLOW`; aggregation timeout returns 503 `ANALYTICS_TIMEOUT`. Exports retain Phase 3 CSV formula protection and explicit USD columns. See [complete methodology and measured performance](ANALYTICS_METHODOLOGY.md).

## Budgets and alerts — Phase 5

All endpoints require authentication, owner-workspace authorization, and `Cache-Control: no-store`. Mutations require CSRF (`X-CSRF-Token`), exact allowed `Origin`, JSON content type, and are limited to 60 requests / 15 minutes per user per process. Manual evaluations (`POST /api/budgets/:id/evaluate`) have an additional 15 requests / minute per user limit.

| Endpoint                              | Behavior                                                                                                                                                                |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/budgets`                    | Paginated `{ items, summary, pagination, accounts }`. Query: `page`, `limit` (1–50), `search`, `status`, `provider`, `includeArchived` (`false` default).               |
| `POST /api/budgets`                   | Create recurring monthly USD budget (HTTP 201 `{ budget, evaluationError }`). Validates scoped `cloudAccountId` belongs to workspace and matches optional `provider`.   |
| `GET /api/budgets/:id`                | `{ budget, recentAlerts }` (up to 20 most recent alerts for this budget).                                                                                               |
| `PATCH /api/budgets/:id`              | Update active budget (`name`, `description`, `amountMinor`, `scope`, `thresholdsBps`, `startMonth`). Reevaluates current period; returns `409 BUDGET_ARCHIVED` if dead. |
| `DELETE /api/budgets/:id`             | Non-destructive archive (`archivedAt` set); retains all `BudgetPeriod` and `BudgetAlert` history.                                                                       |
| `GET /api/budgets/:id/history`        | Paginated historical `BudgetPeriod` snapshots (`page`, `limit` 1–36) with associated `alerts` per period.                                                               |
| `POST /api/budgets/:id/evaluate`      | Manually reevaluate active budget and seal any open past periods; returns `{ budget, alertsCreated, periodKey }`.                                                       |
| `GET /api/budget-alerts`              | Paginated `{ items, unreadCount, pagination, readStateSemantics: "shared-workspace" }`. Query: `page`, `limit` (1–100), `budgetId`, `periodKey`, `readState`.           |
| `GET /api/budget-alerts/unread-count` | `{ unreadCount, readStateSemantics: "shared-workspace" }`.                                                                                                              |
| `PATCH /api/budget-alerts/:id/read`   | Idempotently marks one alert read (`{ alert, unreadCount }`).                                                                                                           |
| `PATCH /api/budget-alerts/read-all`   | Marks all unread alerts in the workspace read (`{ markedCount, unreadCount: 0 }`).                                                                                      |

Strict schemas reject unknown keys (including `workspaceId` and MongoDB operators like `$where`), zero/negative limits, duplicate thresholds, conflicting tag + `*Missing` filters, and past `startMonth` values. Default thresholds are `[5000, 8000, 10000]` basis points (`50%`, `80%`, `100%`). Overlapping budgets are never summed into workspace monetary totals in `summary`. See [BUDGET_METHODOLOGY.md](BUDGET_METHODOLOGY.md).

## Anomaly detection — Phase 6

All endpoints are authenticated, workspace-scoped, and `Cache-Control: no-store`. Mutations require CSRF, exact `Origin`, JSON content type (`60 / 15 min` per user), and manual evaluation adds `10 / min` per user per process.

| Endpoint                          | Behavior                                                                                                                                                                                      |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/anomalies`              | Paginated `{ items, pagination, accounts }`. Filters: `from`, `to`, `provider`, `cloudAccountId`, `service`, `severity`, `status`, `validOnly`, `search`, `sortBy`, `order`, `page`, `limit`. |
| `GET /api/anomalies/summary`      | Counts (`total`, `openCount`, `highOrCriticalCount`, `acknowledgedCount`, `resolvedCount`, `dismissedCount`), `estimatedExcessMinor` (statistical deviation estimate), latest timestamps.     |
| `GET /api/anomalies/:id`          | Full anomaly detail with `evidence` (latest) and `originalEvidence` (immutable snapshot from first detection).                                                                                |
| `GET /api/anomalies/:id/evidence` | Machine-generated evidence, thresholds, `latestDetectionValid`, `latestOutcome`, and timestamps.                                                                                              |
| `PATCH /api/anomalies/:id/status` | Transition lifecycle status (`OPEN`, `ACKNOWLEDGED`, `RESOLVED`, `DISMISSED`) with optional `note` (max 500 chars, no control chars). Records timestamps and user ID.                         |
| `POST /api/anomalies/evaluate`    | Bounded manual detection (`from`, `to`, `cloudAccountId`, `lookbackDays` 14–60; max 90 completed UTC days). Validates scoped account belongs to workspace; excludes current UTC day.          |

See [ANOMALY_METHODOLOGY.md](ANOMALY_METHODOLOGY.md) for mathematical definitions, zero-variance / zero-baseline handling, severity bands, and coverage caveats.

## Resources, optimization, and FinOps Advisor — Phase 7

All endpoints are authenticated, workspace-scoped, and `Cache-Control: no-store`. Mutations require CSRF, exact `Origin`, JSON content type (`60 / 15 min` per user), and manual evaluation adds `15 / min` per user per process.

| Endpoint                                | Behavior                                                                                                                                                           |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /api/resources`                    | Paginated inventory (`provider`, `cloudAccountId`, `resourceType`, `lifecycleState`, `attachmentState`, `search`, `page`, `limit`). Includes telemetry day counts. |
| `GET /api/resources/:id`                | Single authorized resource detail.                                                                                                                                 |
| `GET /api/resources/:id/utilization`    | Daily utilization observations (`days` 1–90, default 14). Null metrics stay null.                                                                                  |
| `POST /api/resources/demo/initialize`   | Idempotently seeds deterministic multi-cloud demo resources & telemetry across active demo accounts (requires demo accounts first) and evaluates rules.            |
| `POST /api/resources/import`            | Bounded JSON import (`cloudAccountId`, `resources` ≤ 200, `utilization` ≤ 1000) for an active authorized account, followed by non-fatal rule evaluation.           |
| `GET /api/recommendations`              | Paginated recommendations (`provider`, `cloudAccountId`, `category`, `priority`, `status`, `validOnly`, `sortBy`, `order`, `page`, `limit`).                       |
| `GET /api/recommendations/summary`      | Non-overlapping conditional monthly savings, active/quantified/unquantified/excluded/applied counts, and category/provider/priority breakdowns.                    |
| `GET /api/recommendations/:id`          | Detail with `evidence`, `originalEvidence`, resource metadata, and up to 30 utilization observations.                                                              |
| `PATCH /api/recommendations/:id/status` | Transition lifecycle status (`OPEN`, `ACCEPTED`, `APPLIED`, `DISMISSED`) with optional `note`. `APPLIED` is user-reported tracking only.                           |
| `POST /api/recommendations/evaluate`    | Manually evaluate workspace or scoped authorized account (`cloudAccountId`). Single-flight guard returns `409 EVALUATION_BUSY` on overlap.                         |
| `GET /api/advisor/summary`              | Read-only deterministic counts by category/priority and strictly separated monetary impact types.                                                                  |
| `GET /api/advisor/actions`              | Ranked prioritized action items (`category` filter, `limit` 1–50) with separated impact types and deep links.                                                      |

See [OPTIMIZATION_METHODOLOGY.md](OPTIMIZATION_METHODOLOGY.md).

## Resources, optimization, and FinOps Advisor — Phase 7

All endpoints are authenticated, workspace-scoped, and `Cache-Control: no-store`. Mutations require CSRF, exact `Origin`, JSON content type (`60 / 15 min` per user), and manual evaluation adds `15 / min` per user per process.

| Endpoint                                | Behavior                                                                                                                                                           |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /api/resources`                    | Paginated inventory (`provider`, `cloudAccountId`, `resourceType`, `lifecycleState`, `attachmentState`, `search`, `page`, `limit`). Includes telemetry day counts. |
| `GET /api/resources/:id`                | Single authorized resource detail.                                                                                                                                 |
| `GET /api/resources/:id/utilization`    | Daily utilization observations (`days` 1–90, default 14). Null metrics stay null.                                                                                  |
| `POST /api/resources/demo/initialize`   | Idempotently seeds deterministic multi-cloud demo resources & telemetry across active demo accounts (requires demo accounts first) and evaluates rules.            |
| `POST /api/resources/import`            | Bounded JSON import (`cloudAccountId`, `resources` ≤ 200, `utilization` ≤ 1000) for an active authorized account, followed by non-fatal rule evaluation.           |
| `GET /api/recommendations`              | Paginated recommendations (`provider`, `cloudAccountId`, `category`, `priority`, `status`, `validOnly`, `sortBy`, `order`, `page`, `limit`).                       |
| `GET /api/recommendations/summary`      | Non-overlapping conditional monthly savings, active/quantified/unquantified/excluded/applied counts, and category/provider/priority breakdowns.                    |
| `GET /api/recommendations/:id`          | Detail with `evidence`, `originalEvidence`, resource metadata, and up to 30 utilization observations.                                                              |
| `PATCH /api/recommendations/:id/status` | Transition lifecycle status (`OPEN`, `ACCEPTED`, `APPLIED`, `DISMISSED`) with optional `note`. `APPLIED` is user-reported tracking only.                           |
| `POST /api/recommendations/evaluate`    | Manually evaluate workspace or scoped authorized account (`cloudAccountId`). Single-flight guard returns `409 EVALUATION_BUSY` on overlap.                         |
| `GET /api/advisor/summary`              | Read-only deterministic counts by category/priority and strictly separated monetary impact types.                                                                  |
| `GET /api/advisor/actions`              | Ranked prioritized action items (`category` filter, `limit` 1–50) with separated impact types and deep links.                                                      |

See [OPTIMIZATION_METHODOLOGY.md](OPTIMIZATION_METHODOLOGY.md).
