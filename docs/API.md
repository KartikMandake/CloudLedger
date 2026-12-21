# API reference

Phase 3 preserves the Phase 1/2 API and adds the endpoints below. All Phase 3 routes require the existing HTTP-only session cookie, a live AuthSession and authorized Workspace. Every query/write is scoped by the server-resolved workspace. A foreign account ID returns 404. Account IDs must be 24-character hex ObjectIds.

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
