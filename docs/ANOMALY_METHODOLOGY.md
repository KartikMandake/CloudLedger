# Anomaly detection methodology — Phase 6

## Objective and canonical granularity

CloudLedger Phase 6 detects **upward daily cloud cost anomalies** at the canonical granularity:

```text
workspaceId + cloudAccountId + service + UTC date
```

Provider identity (`AWS`, `AZURE`, `GCP`) comes from the authorized `CloudAccount`. Multiple daily `CostRecord` entries for the same account-service-date (across regions, resources, or tags) are summed into a single daily observation before evaluation, preventing duplicate overlapping anomalies across tag combinations.

Dimensional breakdowns (`region`, `project`, `team`, `environment`) are computed for **evidence and contribution analysis**, never presented as proven operational root causes.

## Mathematical methodology (`rolling-median-mad-v1`)

Let `actual` be the observed USD expenditure in integer cents on completed UTC date `d`, and let `H` be the set of observed eligible daily totals for the same `(workspaceId, cloudAccountId, service)` within the preceding `lookbackDays = 28` calendar days (`[d − 28, d − 1]`).

- `d` itself and all future dates are strictly excluded from `H`.
- The incomplete current UTC calendar day is excluded from detection.
- Missing dates are **not** replaced with zero; genuinely observed `$0.00` records remain `0`.
- If `|H| < minObservations (14)`, evaluation returns `INSUFFICIENT_HISTORY` and produces no anomaly or fabricated baseline.

Exact half-cent integer scaling avoids premature rounding on even-length medians:

- `baselineHalfCents = median(2 × h for h in H)` (exact integer half-cents)
- `excessHalfCents = 2 × actual − baselineHalfCents`
- `madHalfCents = median(|2 × h − baselineHalfCents| for h in H)`

When `madHalfCents > 0`, the modified z-score is:

```text
modifiedZScore = 0.67448975 × (excessHalfCents / madHalfCents)
```

_(The factor of 2 cancels exactly between numerator and denominator.)_

A candidate day is flagged as an anomaly only when **all** conditions hold:

1. `excessHalfCents > 0` (upward deviation only)
2. `excessHalfCents >= 2 × minExcessMinor` (default **\$10.00** / `1000` cents)
3. If `baselineHalfCents > 0`: `excessHalfCents × 10000 >= baselineHalfCents × minRelativeIncreaseBps` (exact BigInt comparison; default **50.00%** / `5000` bps)
4. Either `modifiedZScore >= 3.5` (when `MAD > 0`), or the deterministic zero-variance fallback holds (when `MAD = 0`: passes steps 1–3 with `statisticalScore = null`, `zeroMadFallback = true`).

When `baselineHalfCents === 0`, `relativeIncreaseBps` is undefined (`null`) and qualification relies on absolute excess (`>= $10.00`). No Infinity, NaN, or LLM-computed figures are ever produced. Statistical scores are **not** calibrated probabilities or fraud predictions.

## Severity classification matrix

Severity is governed primarily by monetary excess above the baseline so trivial dollar fluctuations cannot become `CRITICAL`:

| Severity   | Excess above median baseline | Context                                              |
| ---------- | ---------------------------- | ---------------------------------------------------- |
| `LOW`      | `$10.00 – $49.99`            | Meets minimum statistical and relative impact rules. |
| `MEDIUM`   | `$50.00 – $149.99`           | Meaningful mid-tier spending spike.                  |
| `HIGH`     | `$150.00 – $499.99`          | Substantial upward deviation warranting review.      |
| `CRITICAL` | `>= $500.00`                 | Major monetary deviation above baseline.             |

Each anomaly stores its deterministic `severityReason` separately from its investigation lifecycle `status`.

## Worked numerical examples

1. **Normal day vs. spike**: Suppose 14 prior days hover around \$20.00 (`2000` cents) with `baseline = $20.00`, `MAD = $0.40` (`80` half-cents).
   - Actual = **\$21.50**: excess = \$1.50 (`+7.5%`), fails monetary, relative, and z-score rules → `NORMAL`.
   - Actual = **\$85.00**: excess = \$65.00 (`+325%`), `z = 0.67448975 × (6500 / 40) = 109.60 >= 3.5` → **`ANOMALY`**, severity **`MEDIUM`**.
2. **Half-cent median boundary**: 14 days split 7 × \$10.00 and 7 × \$10.01 → exact `baselineHalfCents = 2001` (`$10.005`).
   - Actual = **\$20.00** (`4000` half-cents): excess = `1999` half-cents (`$9.995`) < `2000` half-cents → **not** flagged.
   - Actual = **\$20.01** (`4002` half-cents): excess = `2001` half-cents (`$10.005`) >= `2000` half-cents → qualifies if relative/z rules pass.
3. **Zero MAD fallback**: 14 identical days at **\$20.00** (`MAD = 0`).
   - Actual = **\$25.00** (+\$5.00) → `NORMAL` (below \$10.00 minimum excess).
   - Actual = **\$35.00** (+\$15.00, +75%) → **`ANOMALY`** (`zeroMadFallback = true`, `statisticalScore = null`, severity **`LOW`**).
4. **Zero baseline**: 14 days at **\$0.00**.
   - Actual = **\$9.99** → `NORMAL`.
   - Actual = **\$10.00** → **`ANOMALY`**, `relativeIncreaseBps = null`, severity **`LOW`**.

## Missing data and coverage caveats

Record presence per day is a coverage proxy, not a verified provider billing completeness watermark. Missing days are shown as gaps in the investigation line chart (`connectNulls={false}`) and excluded from the baseline sample.

## Deduplication, lifecycle, and reevaluation

- Unique database index: `{ workspaceId: 1, cloudAccountId: 1, service: 1, evaluatedDate: 1 }`.
- Detection uses atomic `updateOne(..., { $setOnInsert: { status: "OPEN", detectedAt, originalEvidence }, $set: ... }, { upsert: true })` and catches `E11000` races cleanly.
- Lifecycle statuses: `OPEN`, `ACKNOWLEDGED`, `RESOLVED`, `DISMISSED`. **`RESOLVED`** means the user completed the investigation — CloudLedger never alters cloud infrastructure automatically.
- Reevaluations never overwrite `originalEvidence` or automatically reopen `ACKNOWLEDGED` / `RESOLVED` / `DISMISSED` records.
- If revised historical data makes a previously flagged day no longer anomalous, `latestDetectionValid` flips to `false` and `latestOutcome` becomes `NORMAL`, while preserving original evidence and lifecycle status.
- If later evaluation has `INSUFFICIENT_HISTORY`, the anomaly is **not** marked resolved or invalid.

## Billing integration and limits

- `synchronization.service.js` invokes `detectWorkspaceAnomaliesSafe` post-commit on newly inserted completed dates (up to `30` days automatically, covering `initializeDemo`, manual/scheduled demo sync, and CSV imports). Failures are logged cleanly and never roll back committed billing transactions.
- `demo-sync.job.js` additionally evaluates the previous UTC day after rollover for touched workspaces (never runs when `NODE_ENV === "test"`).
- Bounds: `1000` accounts, `500` account-service series, `20000` daily cells, `30` auto scan days, `90` manual scan days, `15s` MongoDB aggregation timeout, single-flight workspace lock (`409 EVALUATION_BUSY`), `10/min/user` manual evaluate rate limit.

## Explanation and root-cause disclaimer

Explanations are deterministically formatted from exact database values. CloudLedger highlights observed dimensional contributions (region, project, team, environment) alongside historical averages, and **does not** establish operational root causes or validated precision/recall claims. No LLM is used.
