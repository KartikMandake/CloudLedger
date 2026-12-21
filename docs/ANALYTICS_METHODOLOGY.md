# Analytics methodology — Phase 4

## Data and aggregation

The existing `CostRecord` ledger is the only financial source. No parallel normalized collection or materialized balance is introduced. A record remains a daily account/service/region/resource/project/environment/team aggregate. An account lookup restricted to the authenticated workspace supplies provider, source and archive metadata; a foreign explicit account selector returns 404. The browser cannot select another workspace.

`analyticsScope` constructs equality filters and account IDs. `buildAnalyticsPipeline` begins with a workspace/account/date `$match`, derives the provider, and uses `$facet` for the requested summary, grouped sums, daily account coverage, trends and comparisons. The consolidated explorer computes its seven breakdowns, coverage, summary and variance in one aggregation after one account lookup. Individual endpoints compute only their required facets. Only aggregated chart points and bounded groups reach the browser, rather than full records for client-side totals.

The current selected period, adjacent prior period and current calendar MTD can require different dates. The pipeline reads their union, with each facet applying its own date interval. Forecasting instead reads the prior calendar month through UTC today; its daily coverage includes the month to date and the seven preceding completed days. Archived accounts remain included unless `excludeArchived=true`. `sourceType=DEMO|CSV` allows an explicit source distinction. All results can include demo observations and identify that in metadata.

## Financial precision

Money is an integer number of USD cents through grouping, reconciliation and JSON serialization. MongoDB sums are checked for JavaScript safe-integer overflow before financial serialization; an overflow is rejected with `AMOUNT_OVERFLOW`, not returned as an approximate figure. Rational calculations use BigInt intermediates and round half away from zero to a final cent or integer basis point. Positive totals cannot hide overflow through cancellation.

`percentageChangeBps = round((selected − prior) × 10000 / prior)`. A value of 5000 means 50.00%; 10000 means 100.00%. A zero, missing or otherwise unavailable prior amount yields null. Contribution basis points use the same denominator convention. Independently rounded percentage labels can total 99.99% or 100.01%; **cent amounts always reconcile exactly**. Top-N results append an Other amount for all remaining groups. Other is an aggregate and cannot be drilled into as if it were an original category.

The client formats cents directly with BigInt through the existing formatter. Chart axes and geometry use display-only ratios; they never determine financial totals. CSV includes integer cents, exact decimal USD text and the currency. Unsupported currencies cannot enter the Phase 3 ledger. Financial calculations do not use an LLM.

## UTC periods and comparisons

Both input dates are inclusive UTC calendar dates. Database predicates use `date >= from` and `date < to + 1 day`. The custom maximum is 366 days, with supported dates from 2000-01-01 through UTC today. Last 7/30/90 presets include today. Current month starts on UTC day 1; previous month is the preceding full calendar month. No machine-local date conversion determines a bucket.

A selected N-day range compares with the immediately preceding N days, ending the day before the selection. For 2024-02-10 through 2024-02-12, comparison is 2024-02-07 through 2024-02-09. Current MTD percent changes therefore compare equal numbers of calendar days, even when that prior interval crosses a month boundary. The full previous calendar month is a separate forecast reference with no misleading MTD percentage comparison.

Daily buckets begin at UTC midnight; weeks begin Monday at UTC midnight; months begin on the first UTC day. Boundary week/month buckets contain only selected days, not observations outside the range. Series are chronological. Cumulative values sum observed expenditure within the selected interval; missing buckets remain null gaps rather than zero-filled observations.

## Missing and partial observations

- An account/day with one or more matching records is **observed**, including a record whose amount is exactly zero.
- A date without matching records is unobserved: its amount is null, not a confirmed zero. Empty summaries and forecasts return null financial values. An empty breakdown has an internal reconciliation sum of zero with `observed=false`; this does not certify zero expenditure.
- A day's observed sum may be incomplete when another selected account has no matching records. The response includes observed/expected account counts, missing dates and incomplete-account days.
- Average daily expenditure divides by the number of observed UTC billing dates, including today when selected, not all selected dates. The denominator is returned explicitly.
- Today may be partial in every summary, heatmap and trend. No provider data-completeness certification exists for demo/CSV data. Record presence is a documented proxy, not an ingestion watermark.
- For exact service/region/tag filters spanning several accounts, expected coverage uses accounts with any matching observations in the coverage interval. Otherwise unrelated providers with no such service would always disqualify a slice. An explicit account filter still expects that account. This means absence of an entire filtered account cannot be detected; the UI and metadata retain the completeness caveat.

Summary comparisons require some observations in both intervals. They compare observed totals and expose coverage; different completeness can affect the result. Missing categories within an observed period contribute zero to that period's observed category sum, without claiming that a missing date or account incurred zero cost. Provider/service variance entries, largest increases/decreases and the Top-N waterfall reconcile exactly from prior observed total to selected observed total. These are associations, not established causes.

## Forecast version 1

`recent-seven-complete-calendar-days-v1` is a deterministic run-rate estimate. Every selected expected account needs matching records on all seven consecutive UTC days ending yesterday **and every elapsed calendar day of the current month**. No forecast is produced when these checks fail. The input window, missing dates, generation timestamp, method identifier and limitations are returned.

Today is excluded from model inputs because its observations may be partial. Let C be the completed-day MTD observed sum, W the sum over the seven covered days ending yesterday, and R the number of calendar days from today through the month's last day inclusive:

```text
forecast cents = C + round(W × R / 7)
```

The full current day is estimated once along with future days. Partial-today observations are displayed in observed MTD and in the actual line, but are not added again to the forecast. This is the partial-day policy for the general observed-MTD-plus-remaining formula: the model's observed component includes completed days, and its remaining component includes all of today. A separately shown actual MTD can exceed the estimate during a new spike; the estimate is not an upper bound.

Actual month lengths use UTC calendar arithmetic, including February 29. The first day has a completed-MTD baseline of zero and can use the prior month's final seven days. The last day still estimates one full day. The daily run rate is rounded for display only; remaining spending uses the original W/7 rational, avoiding multiplication of a prematurely rounded daily average. Projected cumulative points use that same rational and end at exactly the returned monthly forecast.

**Independent example:** On 2024-02-10, completed February days 1–9 each contain $1.00 and today's partial record is $0.25. W = $7.00, C = $9.00, R = 20 (February has 29 days). Observed current MTD is $9.25; estimated remaining expenditure is $20.00; end-of-month forecast is $29.00. Today's $0.25 is not double counted. With one extra cent on February 9, W = 701 cents, C = 901 cents, remaining = round(701 × 20 / 7) = 2003 cents and forecast = 2904 cents, despite a displayed daily run rate of 100 cents.

This method assumes recent covered spending continues. It does not model commitments, credits, seasonality, growth, billing lag or newly provisioned resources. No confidence interval, forecast accuracy statistic or provider completeness guarantee is claimed. A later method can replace the forecasting service contract without changing the ledger or authentication layer.

## Bounds, exports and performance

Inputs are strict validated scalars; unknown fields (including workspace IDs), query objects and duplicate query keys are rejected. Bounds: 366 selected days, 1000 selected accounts, 1000 categories per grouped dimension, 5000 trend bucket/category cells, 20000 daily account cells per facet, Top-N 1–20, table page 1–100 and page size 1–100. Aggregations have a 15-second execution budget; a MongoDB query timeout returns a controlled 503. Other complexity bounds return 422 and require narrower filters. Authenticated analytics requests are rate limited to 120/minute per user per process, with no shared HTTP response cache.

Detailed CSV is limited to 5000 records; exceeding it rejects the export rather than silently truncating it. Breakdown CSV contains all bounded dimension groups rather than just the Top-N or current page. Both reuse all active scope/date filters and CSV formula-prefix protection. Workspace IDs, record IDs and account database IDs are omitted from financial exports. API account IDs are returned only where authorized navigation/filtering needs them. Export failures retain the standardized JSON error envelope; attachment headers are only set after generation succeeds.

Existing compound indexes were inspected. The real execution plans used workspace/account/date index scans, not a collection scan, so no speculative new index was added. Query cost still scales with matching ledger size and grouped facets. There is no preaggregation, cache or production load-test claim.

On 2026-12-21, `node scripts/benchmark-analytics.mjs` measured the full consolidated explorer (`last90`, all dimensions, one warmup then five serial samples) against isolated generated MongoDB datasets. Service latency includes account lookup, aggregation and response shaping, not HTTP/browser/network overhead. Windows 11 kernel 10.0.26100, Intel i5-13420H, 12 logical CPUs, Node 26.4.0, MongoDB 8.3.16; browser checks ran concurrently. Results are local observations, not production SLOs. Node 24 remains the recommended project LTS.

| Records / accounts | Five measured samples (ms)                  | Median (ms) | Nearest-rank p95 (ms) | Documents / keys examined |
| ------------------ | ------------------------------------------- | ----------- | --------------------- | ------------------------- |
| 2520 / 3           | 111.29, 98.62, 97.72, 99.34, 97.35          | 98.62       | 111.29                | 2520 / 3113               |
| 63000 / 75         | 2405.16, 2551.97, 2445.73, 2830.64, 2318.50 | 2445.73     | 2830.64               | 63000 / 77849             |

The winning plan in both runs was `PROJECTION_DEFAULT → FETCH → OR → IXSCAN`, using `workspaceId_1_cloudAccountId_1_date_-1__id_-1` for the selected/previous/MTD union. Examined keys can exceed documents because union ranges overlap. Five samples are too few to characterize production tail latency. The benchmark creates ephemeral local data only and saves the complete execution-plan report to ignored `.cache/analytics-benchmark.json`. Re-running produces new measured values without touching application data.

## Verification

Unit fixtures independently establish UTC boundaries, integer rounding, missing versus zero, Top-N/waterfall reconciliation and leap/first/final-day forecasting. Integration fixtures directly insert a tiny persisted ledger with a manually calculated selected total of 1500 cents and prior total of 1000 cents; tests exercise actual MongoDB facets, authorization, all filters, exports, limits and persisted forecasts. Chromium exercises the demo-backed UI, URL filters, drilldown, charts, CSV downloads, refresh, light/dark/mobile layouts and recoverable errors. See the development log for final executed counts.
