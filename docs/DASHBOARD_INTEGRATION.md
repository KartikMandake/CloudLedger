# Dashboard integration & product consolidation — Phase 8

## Architecture

Phase 8 consolidates Phases 1–7 into a unified executive workspace at `/dashboard`, powered by a single authenticated endpoint:

```text
GET /api/dashboard/overview
```

- **No duplicate metrics collection or cache**: `server/src/services/dashboard.service.js` reuses Phase 4 (`getAnalytics`), Phase 5 (`listBudgets`), Phase 6 (`getAnomalySummary`, `listAnomalies`), and Phase 7 (`getRecommendationsSummary`, `listRecommendations`, `getAdvisorActions`) directly in-process — no internal HTTP calls.
- **Fault isolation**: module queries execute via bounded `Promise.allSettled`. Non-critical module failures mark `{ available: false, error }` in `modules` rather than taking down the entire dashboard. Authentication and workspace authorization failures still fail securely (`401` / `403`).
- **One request vs. nine**: reduces dashboard boot from up to 9 independent frontend requests to a single `/api/dashboard/overview` call (plus the existing layout unread-alert badge check).

## KPIs, date semantics, and scope honesty

| Panel                             | Scope                                                                         | Source                                                      |
| --------------------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Observed MTD spend                | Current UTC month-to-date (vs. prior equal-duration period)                   | Phase 4 `getAnalytics(..., 'explorer')`                     |
| Multi-cloud spend trend           | Last 30 UTC calendar days (explicit gaps for missing dates)                   | Phase 4 `getAnalytics(..., 'trends')`                       |
| Provider breakdown & top services | Current UTC month-to-date                                                     | Phase 4 `explorer` breakdowns                               |
| Forecasted month-end              | Current UTC calendar month (`recent-seven-complete-calendar-days-v1`)         | Phase 4 `getAnalytics(..., 'forecast')`                     |
| Budget health                     | Active monthly UTC budgets (never summed across overlapping scopes)           | Phase 5 `listBudgets`                                       |
| Anomaly monitoring                | Valid `OPEN` / `ACKNOWLEDGED` anomalies (excludes resolved/dismissed/invalid) | Phase 6 `getAnomalySummary` + `listAnomalies`               |
| Resource optimization             | Fresh valid `OPEN` / `ACCEPTED` non-overlapping savings                       | Phase 7 `getRecommendationsSummary` + `listRecommendations` |
| Priority Advisor actions          | Read-only deterministic queue with separated monetary impacts                 | Phase 7 `getAdvisorActions`                                 |

**Concrete freshness defect fixed in Phase 8**: `getRecommendationsSummary` previously relied solely on `latestEvaluationValid: true` and did not verify the live `CloudResource.observedAt` timestamp. It now checks `archivedAt: null` and `isEvidenceFresh(resource.observedAt, now)`, immediately excluding stale recommendations and reporting `staleExcludedCount` even before scheduled reevaluation runs.

## First-run demo onboarding

For empty workspaces (`workspaceSummary.isEmpty === true`), `/dashboard` displays `DemoOnboarding`:

1. **Explore demo workspace**: idempotent, resumable 3-step sequence reusing existing endpoints (`POST /api/demo/initialize` → `POST /api/resources/demo/initialize` → optional `POST /api/dashboard/onboarding/sample-budget`). Each step can be retried safely on failure without duplicating data.
2. **Bring your own data**: direct links to `/cloud-accounts/new` and `/billing/import` without ever synthesizing telemetry for user-imported accounts.

## Grouped navigation & shared UX

`ControlRoomLayout.jsx` organizes all real supported routes into semantic FinOps groups (**Overview**, **Cost Intelligence**, **Governance**, **Investigations**, **Optimization**, **Insights**, **Configuration**) with active route highlighting, unread alert badge, responsive mobile drawer, user/workspace footer, and `Sign out`. `/dashboard` preserves the greeting `Welcome, {displayName}.`, workspace name, and `Sign out` accessibility contract.

## Performance measurements

Isolated local benchmark (`npm run benchmark:dashboard`, saved to `.cache/dashboard-benchmark.json`, Windows 11 `10.0.26100`, Intel i5-13420H / 12 logical CPUs, Node `v26.4.0`, MongoDB `8.3.16`; 3 accounts, 2,520 `CostRecord` rows, 18 resources, 1 budget, 1 warmup + 5 serial calls):

- Samples (ms): `113.66, 92.42, 93.66, 76.12, 82.71`
- Median: **92.42 ms**
- Nearest-rank p95: **113.66 ms**

_(Local single-machine observations, not production scalability guarantees.)_

## Captured screenshots

Actual Chromium screenshots captured during `client/tests/dashboard.spec.js`:

- `docs/screenshots/dashboard-onboarding-desktop.png` (1440px empty workspace onboarding)
- `docs/screenshots/dashboard-desktop-light.png` (1440px populated executive dashboard, light theme)
- `docs/screenshots/dashboard-desktop-dark.png` (1440px populated executive dashboard, dark theme)
- `docs/screenshots/dashboard-mobile.png` (390px mobile responsive layout)

## Known limitations

- No production deployment, multi-member RBAC, external email/Slack delivery, or LLM features.
- Single-process rate limits and no Redis cache layer.
- Simulated billing/SKU estimates remain explicitly labeled.
