# Cloud resource optimization & advisor methodology — Phase 7

CloudLedger Phase 7 is a **recommendation and monitoring layer**, not an autonomous cloud-infrastructure management tool. It never executes live cloud SDK mutations (stop, resize, or delete), never connects to live cloud credentials, and never calls an external LLM.

## Inventory and telemetry schemas

- **`CloudResource`**: normalized provider-independent inventory (`COMPUTE_INSTANCE`, `BLOCK_STORAGE`) scoped by unique `{ workspaceId, cloudAccountId, externalResourceId }`. Stores configuration (`instanceType`, `vcpu`, `memoryMiB`, `sizeGiB`, `volumeType`), `lifecycleState`, `attachmentState`, optional `unattachedSince`, tags, nullable `currentMonthlyCostMinor` / `computeComponentCostMinor`, `costEstimateSource` (`SIMULATED_CATALOG`, `IMPORTED`, `UNAVAILABLE`), `dataSource` (`DEMO`, `CSV_IMPORT`), and `observedAt`.
- **`ResourceUtilization`**: daily UTC aggregates keyed by unique `{ workspaceId, cloudResourceId, observationDate }`, storing nullable integer basis points (`0..10000`) for avg/peak CPU and memory, nullable network ingress/egress bytes, `observationCoverage` (`COMPLETE`, `PARTIAL`, `MISSING_MEMORY`, `NO_NETWORK`), and `source`. Missing metrics remain `null` — never zero-filled.

## Simulated vs. imported data

- Demo fixture generation (`resource-demo.adapter.js`) populates 18 deterministic resources across AWS (8), Azure (5), and GCP (5) demo accounts covering healthy compute, rightsizing candidates, idle compute (separable compute cost), unattached storage (sustained `>= 7d` & unknown duration/cost), attached storage, missing memory, and incomplete telemetry. Existing Phase 3 `CostRecord` billing rows (2,520 records) remain untouched.
- Simulated SKU prices (`simulated-sku-catalog-v1`) are clearly labeled `SIMULATED_CATALOG` and are **not** official live provider prices.
- `POST /api/resources/import` accepts bounded user-imported inventory (`<= 200` resources) and daily utilization (`<= 1,000` observations) for an authorized active account. CloudLedger never synthesizes telemetry for user-imported real accounts.

## Evidence freshness

Inventory `observedAt` must be within `MAX_EVIDENCE_AGE_DAYS = 7` of evaluation time. Stale resources produce `latestOutcome = "STALE_EVIDENCE"`, set `latestEvaluationValid = false`, and are excluded from aggregate savings totals.

## Optimization rules

1. **Idle Compute (`idle-compute-v1`)**: `COMPUTE_INSTANCE`, `RUNNING`, non-stale, last 14 complete UTC days, `>= 12` CPU and `>= 12` network observations, avg CPU `<= 5%`, peak CPU `<= 10%`, daily network `<= 50 MiB`. Uses `computeComponentCostMinor` when separable; otherwise produces a review-only opportunity (`estimatedMonthlySavingsMinor = null`, `dataQuality = "REVIEW_ONLY"`). Missing CPU/network never counts as zero.
2. **Compute Rightsizing (`compute-rightsizing-v1`)**: `COMPUTE_INSTANCE`, `RUNNING`, non-stale, `>= 12` CPU observations, avg CPU `< 30%`, peak CPU `< 60%`. Requires `>= 12` memory observations AND a smaller compatible catalog SKU keeping peak CPU `<= 65%` and peak memory `<= 75%` of target capacity AND positive comparable cost difference (`current - candidate > 0`). Missing memory, insufficient headroom, or missing cost yields review-only (`null` savings, no target SKU).
3. **Unattached Storage (`unattached-storage-v1`)**: `BLOCK_STORAGE`, explicit `UNATTACHED`, non-stale. When `unattachedSince` is known, requires `>= 7` unattached days (`dataQuality = "HIGH"` if cost known). Without attachment duration history, reports a current unattached-storage review (`dataQuality = "LOW"`). Never recommends irreversible deletion without snapshot/retention verification.

## Worked savings examples

- **Idle compute**: AWS Legacy Runner 01 (`m6i.xlarge`) has total monthly estimate **\$155.00** including \$15.00 residual storage, with separable `computeComponentCostMinor = 14000` (**\$140.00**). Avg CPU = `1.4%`, peak = `4.6%`, network = `5 MiB/day` across 14 days → recommends idle review with conditional savings **\$140.00/mo** (excludes the \$15.00 residual storage).
- **Rightsizing**: AWS Worker Large 01 (`m6i.2xlarge`, 8 vCPU / 32 GiB, **\$280.00/mo**) averages `12%` CPU (peak `22%`) and `19%` memory (peak `31%`). Candidate `m6i.xlarge` (4 vCPU / 16 GiB, **\$140.00/mo**) keeps conservative CPU/memory headroom → estimated savings `28000 − 14000 = 14000` (**\$140.00/mo**).
- **Unattached storage**: 500 GiB volume unattached 18 days at **\$40.00/mo** → conditional savings **\$40.00/mo**.

## Overlapping recommendation handling

Idle compute and rightsizing share `mutuallyExclusiveGroup: "compute:<cloudResourceId>"`. When both recommend action on the same resource, **Idle Compute takes precedence** (`includedInSavingsTotal = true`), and Rightsizing remains visible as an alternative (`includedInSavingsTotal = false`). Aggregate savings sum **only** compatible, non-overlapping, valid `OPEN`/`ACCEPTED` opportunities in exact integer cents.

## Recommendation lifecycle

Statuses: `OPEN`, `ACCEPTED`, `APPLIED`, `DISMISSED`. **`APPLIED` is user-reported tracking only** and does not verify realized cloud savings. Reevaluation preserves `originalEvidence` and user decisions. If new evidence invalidates a recommendation, `latestEvaluationValid` becomes `false` and `includedInSavingsTotal` becomes `false`. If an `APPLIED` recommendation remains valid under new evidence, `recurredAfterApplied` is flagged `true` without overwriting the historical action.

## Unified FinOps Advisor

The read-only deterministic advisor (`advisor.service.js`) aggregates valid signals from Phases 4–7 without duplicating source tables or calling an LLM:

- `BUDGET_RISK` (Phase 5 `EXCEEDED` / `REACHED` / `WARNING` / `PROJECTED_EXCEEDED`)
- `SPEND_ANOMALY` (Phase 6 `OPEN` / `ACKNOWLEDGED` with `latestDetectionValid: true`)
- `RESOURCE_OPTIMIZATION` / `DATA_QUALITY` (Phase 7 valid `OPEN` / `ACCEPTED` recommendations)
- `COST_ALLOCATION` (Phase 4 unallocated `project` tag spend over last 30 UTC days)

Actions are ranked deterministically by `priority` (`HIGH` > `MEDIUM` > `LOW`), then `impactMinor` descending, then `category`. Monetary impact types (**budget variance**, **statistical anomaly excess**, **estimated monthly savings**, and **unallocated tag spend**) are **strictly separated** and never summed into one figure.

## Known limitations

- Simulated SKU pricing (`SIMULATED_CATALOG`) is not official live provider pricing.
- Estimated savings are conditional estimates, never verified realized savings.
- Single-owner workspace model, USD only, bounded inline evaluation (`1000` resources, `20000` telemetry rows/pass).
