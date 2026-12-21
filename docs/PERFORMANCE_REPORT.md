# Performance & Load-Test Report (Phase 9)

All measurements below were captured locally on commit `494e096` with Phase 9 hardening changes applied, using isolated ephemeral MongoDB replica sets (`mongodb-memory-server-core`). **These are single-machine local measurements, not production SLOs.**

## 1. Environment

| Property       | Value                                                  |
| -------------- | ------------------------------------------------------ |
| Node.js        | `v26.4.0` (CI targets Node `24` LTS)                   |
| MongoDB        | `8.3.16` (1-member local replica set)                  |
| OS             | Windows 11 (`win32`, `10.0.26100`)                     |
| CPU            | 13th Gen Intel(R) Core(TM) i5-13420H (12 logical CPUs) |
| Temp directory | `D:\Projects\CloudLedger\.cache\tmp`                   |

## 2. Module Benchmarks (1 warmup + 5 serial runs)

### Analytics Explorer (`npm run benchmark:analytics`, `last90`, unfiltered)

| Cost records | Accounts |      Median | p95 (max of 5) | Docs examined | Keys examined | Plan                                                   |
| -----------: | -------: | ----------: | -------------: | ------------: | ------------: | ------------------------------------------------------ |
|        2,520 |        3 |   102.10 ms |      119.39 ms |         2,520 |         3,113 | `IXSCAN workspaceId_1_cloudAccountId_1_date_-1__id_-1` |
|       63,000 |       75 | 2,385.63 ms |    2,459.36 ms |        63,000 |        77,849 | `IXSCAN workspaceId_1_cloudAccountId_1_date_-1__id_-1` |

### Budget Evaluation (`npm run benchmark:budgets`, 20 budgets per `$facet` batch)

| Cost records | Accounts | Budgets |      Median | p95 (max of 5) |
| -----------: | -------: | ------: | ----------: | -------------: |
|        2,520 |        3 |      10 |   286.11 ms |      299.62 ms |
|       25,200 |       30 |      25 | 1,271.05 ms |    1,287.19 ms |

### Anomaly Detection (`npm run benchmark:anomalies`, 30 complete UTC days, 28d lookback)

| Cost records | Accounts | Series | Anomalies | Median total |   p95 total | Median agg | Median baseline+persist |
| -----------: | -------: | -----: | --------: | -----------: | ----------: | ---------: | ----------------------: |
|        2,520 |        3 |     14 |         6 |    175.45 ms |   187.70 ms |   20.62 ms |               144.77 ms |
|       25,200 |       30 |    140 |        60 |  1,694.81 ms | 1,716.49 ms |  172.59 ms |             1,493.40 ms |

### Resource Optimization (`npm run benchmark:optimization`)

| Resources | Observations | Valid recs | Savings/mo | Median total | p95 total | Median agg | Median rules | Median persist |
| --------: | -----------: | ---------: | ---------: | -----------: | --------: | ---------: | -----------: | -------------: |
|        18 |          146 |         14 |   \$972.00 |    132.38 ms | 158.38 ms |   10.75 ms |      0.78 ms |      117.36 ms |
|        90 |          730 |         70 | \$4,860.00 |    538.48 ms | 563.54 ms |   19.09 ms |      3.23 ms |      511.56 ms |

### Consolidated Executive Dashboard (`npm run benchmark:dashboard`)

| Accounts | Cost records | Resources | Budgets |       Median | p95 (max of 5) | Samples                             |
| -------: | -----------: | --------: | ------: | -----------: | -------------: | ----------------------------------- |
|        3 |        2,520 |        18 |       1 | **62.06 ms** |   **76.37 ms** | `76.37, 58.62, 64.45, 59.85, 62.06` |

## 3. Core Index `explain('executionStats')` Summary

Measured directly against the 3-account / 2,520-record / 18-resource demo fixture:

| Query                                       | Stage    | Index                                                | Docs examined | Keys examined | Returned |
| ------------------------------------------- | -------- | ---------------------------------------------------- | ------------: | ------------: | -------: |
| `CostRecord` 30d account range              | `IXSCAN` | `workspaceId_1_cloudAccountId_1_date_-1__id_-1`      |           840 |           843 |      840 |
| `Anomaly` open & valid                      | `IXSCAN` | `workspaceId_1_status_1_severity_1_evaluatedDate_-1` |             6 |             6 |        6 |
| `BudgetAlert` unread desc                   | `IXSCAN` | `workspaceId_1_readAt_1_createdAt_-1__id_-1`         |             3 |             3 |        3 |
| `OptimizationRecommendation` active & valid | `IXSCAN` | `workspaceId_1_status_1_latestEvaluationValid_1`     |            14 |            14 |       14 |

No speculative indexes were added; only the justified unique partial index `{ workspaceId: 1, onboardingKey: 1 }` on `Budget` was added to prevent concurrent sample-budget duplicates (`CL9-002`).

## 4. Bounded Concurrent HTTP Load Test (`npm run loadtest:local`)

Executed against an isolated Express app + ephemeral MongoDB replica set with full cookie auth, 3 accounts, 2,520 `CostRecord` rows, 18 resources, 1 budget, and test-only elevated rate ceilings (to measure application/DB behavior rather than tripping 60/min caps). Total requests: **400** (80 per endpoint across concurrencies 1, 5, 10, 20).

| Endpoint                           | Concurrency | Requests | Errors | 429s |    Median |       p95 |       Max |   Throughput |
| ---------------------------------- | ----------: | -------: | -----: | ---: | --------: | --------: | --------: | -----------: |
| `GET /api/dashboard/overview`      |           1 |       10 |      0 |    0 |  79.01 ms | 110.18 ms | 110.18 ms |  12.21 req/s |
| `GET /api/dashboard/overview`      |           5 |       10 |      0 |    0 | 287.85 ms | 320.43 ms | 320.43 ms |  16.73 req/s |
| `GET /api/dashboard/overview`      |          10 |       20 |      0 |    0 | 438.46 ms | 479.36 ms | 479.36 ms |  22.29 req/s |
| `GET /api/dashboard/overview`      |          20 |       40 |      0 |    0 | 854.53 ms | 887.96 ms | 902.16 ms |  23.21 req/s |
| `GET /api/analytics/explorer`      |           1 |       10 |      0 |    0 |  75.83 ms |  84.10 ms |  84.10 ms |  13.59 req/s |
| `GET /api/analytics/explorer`      |           5 |       10 |      0 |    0 |  99.60 ms | 103.73 ms | 103.73 ms |  50.32 req/s |
| `GET /api/analytics/explorer`      |          10 |       20 |      0 |    0 | 163.54 ms | 190.66 ms | 190.66 ms |  60.07 req/s |
| `GET /api/analytics/explorer`      |          20 |       40 |      0 |    0 | 299.93 ms | 345.47 ms | 349.33 ms |  64.39 req/s |
| `GET /api/budgets`                 |           1 |       10 |      0 |    0 |  29.45 ms |  31.92 ms |  31.92 ms |  40.29 req/s |
| `GET /api/budgets`                 |           5 |       10 |      0 |    0 |  36.59 ms |  38.11 ms |  38.11 ms | 134.24 req/s |
| `GET /api/budgets`                 |          10 |       20 |      0 |    0 |  75.88 ms |  83.53 ms |  83.53 ms | 128.43 req/s |
| `GET /api/budgets`                 |          20 |       40 |      0 |    0 | 145.36 ms | 161.43 ms | 162.23 ms | 135.38 req/s |
| `GET /api/anomalies`               |           1 |       10 |      0 |    0 |  27.20 ms |  31.64 ms |  31.64 ms |  43.01 req/s |
| `GET /api/anomalies`               |           5 |       10 |      0 |    0 |  44.83 ms |  50.12 ms |  50.12 ms | 106.10 req/s |
| `GET /api/anomalies`               |          10 |       20 |      0 |    0 |  83.47 ms |  91.84 ms |  91.84 ms | 115.59 req/s |
| `GET /api/anomalies`               |          20 |       40 |      0 |    0 | 143.95 ms | 163.50 ms | 164.00 ms | 131.30 req/s |
| `GET /api/recommendations/summary` |           1 |       10 |      0 |    0 |  30.93 ms |  33.88 ms |  33.88 ms |  35.48 req/s |
| `GET /api/recommendations/summary` |           5 |       10 |      0 |    0 |  34.36 ms |  36.12 ms |  36.12 ms | 148.82 req/s |
| `GET /api/recommendations/summary` |          10 |       20 |      0 |    0 |  64.65 ms |  69.52 ms |  69.52 ms | 152.97 req/s |
| `GET /api/recommendations/summary` |          20 |       40 |      0 |    0 | 111.76 ms | 114.50 ms | 115.25 ms | 175.43 req/s |

## 5. Bottlenecks & Future Scaling Notes

1. **`GET /api/dashboard/overview` throughput (~23 req/s at c=20)**: Still runs `getAnalytics(..., 'explorer')`, `getAnalytics(..., 'forecast')`, and `getAdvisorActions(...)` (which re-runs a `last30` project breakdown) inside one call. At larger workspace sizes (>50k rows), sharing pre-fetched analytics/summary objects across dashboard sub-sections or adding short-TTL per-workspace caching would reduce CPU contention.
2. **Large-scale evaluation persistence**: Anomaly detection and optimization evaluation spend ~88–95% of runtime on sequential per-record MongoDB `updateOne` upserts (`bulkWrite` would improve write throughput if a tenant exceeds hundreds of resources/anomalies).
3. **Production latency**: Network RTT to MongoDB Atlas, TLS termination, and shared-cluster IOPS will differ from local in-memory replica-set measurements.
