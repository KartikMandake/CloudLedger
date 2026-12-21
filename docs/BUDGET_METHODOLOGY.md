# Budget methodology — Phase 5

## Scope and supported periods

CloudLedger Phase 5 supports **recurring UTC calendar-month USD budgets** (`periodType: "monthly"`, `currency: "USD"`). Weekly, quarterly, annual and multi-currency budgets are intentionally outside Phase 5 scope.

Each budget belongs to a single server-resolved workspace (`workspaceId`) and targets either the entire workspace or a strict combination of existing `CostRecord` dimensions:

- `provider` (`AWS`, `AZURE`, `GCP`)
- `cloudAccountId` (must exist and belong to the authenticated workspace; conflicts with `provider` return `400 SCOPE_MISMATCH`)
- `service`, `region` (exact case-sensitive equality)
- `project`, `team`, `environment` (exact equality) or `projectMissing` / `teamMissing` / `environmentMissing` (`true` matches empty/null Unallocated tags; cannot be combined with an explicit value for the same tag)

Arbitrary MongoDB query operators are rejected by strict Zod schemas. Archived cloud accounts remain included in historical and current evaluations so archival never erases spend from budget tracking.

Because multiple budgets can overlap (e.g., an entire-workspace budget and an AWS EC2 budget), the Budgets UI and API summary **never sum budget limits or observed spend across budgets as workspace financial totals**.

## Spend calculation and precision

All monetary values are safe integer USD cents (`amountMinor`, `costAmountMinor`). Limits must be strictly positive (`>= 1` cent, `<= 999,999,999,999` cents).

Evaluations aggregate `CostRecord` directly in MongoDB via batched `$facet` pipelines (`20` budgets per batch, `15s` execution budget) — no raw records are transferred to the browser and no duplicate cost collection is introduced.

- **Observed MTD expenditure**: sum of all matching `CostRecord` rows in `[YYYY-MM-01, today]` UTC, **including partial current-day records**.
- **Missing vs. observed zero**: if zero matching rows exist in the period, `observedAmountMinor` is `null` and status is `NO_DATA`. If one or more matching rows exist with amount `0`, `observedAmountMinor` is `0` and status is `ON_TRACK`.
- **Remaining / overspent**: `remainingAmountMinor = max(0, limit - observed)`, `overspentAmountMinor = max(0, observed - limit)`.
- **Utilization (basis points)**: `percentageBps(observed, limit)` using BigInt rational rounding half away from zero (`10000` bps = `100.00%`).
- **Average observed daily spend**: `observed / availableBillingDays` rounded to the nearest cent (returns `null` when `NO_DATA`).

## Thresholds and statuses

Default thresholds are `[5000, 8000, 10000]` basis points (`50%`, `80%`, `100%`). Custom configurations accept `1–10` unique integer basis-point values between `1` (`0.01%`) and `100000` (`1000%`), stored sorted ascending.

Threshold comparisons use **exact BigInt integer arithmetic** without floating-point division or premature rounding:

```text
observedAmountMinor × 10000 >= limitAmountMinor × thresholdBasisPoints
```

Actual spend status rules (derived strictly from **observed** spend):

| Status     | Condition                                                                                        |
| ---------- | ------------------------------------------------------------------------------------------------ |
| `NO_DATA`  | No matching billing observations exist for the period (`observedAmountMinor === null`).          |
| `EXCEEDED` | Observed expenditure is strictly greater than the limit (`observed > limit`).                    |
| `REACHED`  | Observed expenditure exactly equals the limit (`observed === limit`).                            |
| `WARNING`  | `observed < limit`, and observed reaches the highest configured threshold strictly below `100%`. |
| `ON_TRACK` | Observed expenditure exists and is below the warning threshold (or no threshold below `100%`).   |

For custom threshold sets without any threshold below `100%` (e.g., `[10000, 12000]`), budgets stay `ON_TRACK` until `REACHED` or `EXCEEDED`, while alerts still fire when `100%` or `120%` is crossed.

## Forecast risk (kept separate from actual status)

Forecasting reuses Phase 4's `forecastFromObservations` service (`recent-seven-complete-calendar-days-v1`):

- Requires complete daily observations for every expected filtered account on all 7 consecutive completed UTC days ending yesterday **and** every elapsed calendar day of the current month.
- Excludes partial today from model inputs and estimates full today plus remaining calendar days once.
- Returns `forecastRisk`:
  - `PROJECTED_EXCEEDED`: forecast available and `forecastAmountMinor > limitAmountMinor`
  - `ON_TRACK`: forecast available and `forecastAmountMinor <= limitAmountMinor`
  - `UNAVAILABLE`: insufficient coverage; no forecast figure is fabricated.

A budget can therefore show actual status `ON_TRACK` alongside forecast risk `PROJECTED_EXCEEDED`.

## Worked example

Suppose a monthly AWS EC2 budget has limit **\$100.00** (`10000` cents) and thresholds `[5000, 8000, 10000]` (`50%`, `80%`, `100%`):

- **Observed = \$79.99 (`7999` cents)**: `7999 × 10000 = 79,990,000 < 80,000,000 = 10000 × 8000`.
  - Status: `ON_TRACK` (does **not** trigger the 80% warning prematurely).
  - Remaining: `2001` cents (\$20.01), utilization: `7999` bps (`79.99%`).
  - Alerts triggered: `50%` only.
- **Observed = \$80.00 (`8000` cents)**: exact equality `80,000,000 >= 80,000,000`.
  - Status: `WARNING`.
  - Alerts triggered: `50%` (already persisted, skipped) and `80%` (newly persisted).
- **Observed = \$100.00 (`10000` cents)**: status `REACHED`, remaining `0`, overspent `0`, `100%` alert persisted.
- **Observed = \$105.00 (`10500` cents)**: status `EXCEEDED`, remaining `0`, overspent `500` cents (\$5.00), utilization `10500` bps (`105.00%`).
- **Missing-day forecast example**: if the 7-day window lacks observations for yesterday, `forecastAvailable = false`, `forecastAmountMinor = null`, `forecastRisk = "UNAVAILABLE"`.

## Alert deduplication and lifecycle

`BudgetAlert` enforces a database-level unique index:

```text
{ workspaceId: 1, budgetId: 1, periodKey: 1, thresholdBasisPoints: 1 }
```

- Alert creation uses atomic `updateOne(..., { $setOnInsert: ... }, { upsert: true })` and treats concurrent duplicate-key `E11000` outcomes as already persisted.
- If a single billing sync crosses multiple thresholds (e.g., `50%`, `80%`, `100%` at once), every newly reached threshold event is persisted.
- Alerts are immutable historical evidence: raising a budget limit later changes current status/metrics, but never deletes prior alerts or reissues the same `(budget, periodKey, thresholdBasisPoints)` notification.
- Repeated evaluations, server restarts, concurrent evaluations, demo re-initialization, sync retries, and duplicate CSV uploads cannot create duplicate alerts.

## Historical periods and monthly rollover

`BudgetPeriod` holds one snapshot per `(workspaceId, budgetId, periodKey)` (unique index):

- Editing a budget updates the active current month's configuration (`amountMinor`, `scope`, `thresholdsBps`, `name`) and applies to future months.
- When evaluating in a new UTC calendar month (`periodKey > previousPeriod.periodKey`), any open previous period (`closedAt: null`) is evaluated **using its own snapshotted limit/scope/thresholds** and sealed with `closedAt`. Editing the live budget never alters closed historical limits or past-period alerts.
- Monthly rollover naturally opens a new `periodKey` (`YYYY-MM`), so thresholds can fire again for the new month.
- `DELETE /api/budgets/:id` archives the budget (`archivedAt = now`) rather than deleting history. Archived budgets cannot be edited or reevaluated; all `BudgetPeriod` and `BudgetAlert` records remain readable.

## Notification read-state semantics

Current CloudLedger workspaces are single-owner (`ownerId === user._id`). Accordingly, `BudgetAlert.readAt` and `readBy` represent **shared-workspace** read state (`readStateSemantics: "shared-workspace"`). A future multi-member collaboration phase can add per-user read receipts without altering the alert event schema.

## Billing workflow integration

- `synchronization.service.js` invokes `evaluateWorkspaceBudgetsSafe(workspaceId, { reason: syncType })` immediately **after** the billing transaction commits. This covers manual demo sync, scheduled demo sync (`DEMO_SCHEDULED`), `initializeDemo`, and CSV import confirmation (`CSV_IMPORT`).
- Evaluation errors are caught, logged as structured JSON (`budget.evaluation.failed` with safe code), and **never** roll back or mark committed billing records as failed.
- Creating or editing a budget triggers immediate evaluation of that budget without requiring another billing import.
- Transient failures can be recovered manually via `POST /api/budgets/:id/evaluate` or on the next successful sync / scheduled demo run.
- External email or Slack notifications are **not** delivered in Phase 5; notifications are persisted in-app only.

## Known limitations

- Single-owner workspace read state (no per-member receipts yet).
- Record presence serves as the coverage proxy; partial current-day records are included in observed spend, so actual spending may be higher when coverage is incomplete.
- Evaluation runs inline per workspace (bounded to 200 active budgets, 1,000 accounts, 20 budgets per `$facet` batch, 15s timeout) rather than through a separate queue/Redis worker.
- No email/Slack/webhook delivery, and no multi-currency or non-monthly periods.
