# CloudLedger — 3–5 Minute Evaluator Demo Script

Use this concise walkthrough to present CloudLedger clearly without needing cloud-provider credentials or external LLM keys.

## 1. The Problem (0:00 – 0:25)

- Multi-cloud teams juggle AWS, Azure, and GCP billing exports with inconsistent schemas, missing tags, silent cost spikes, and idle resources.
- CloudLedger solves this in a single-tenant-isolated MERN FinOps Control Room using **exact integer-cent math**, **transparent deterministic analytics**, and **zero autonomous infrastructure mutations**.

## 2. Sign In & Guided Onboarding (0:25 – 0:55)

- Open `/register`, create a fresh workspace (note: registration creates user + workspace + session inside a MongoDB transaction; cookies are HTTP-only `SameSite=Lax`, nothing in `localStorage`).
- On the empty `/dashboard`, click **Explore demo workspace**:
  - Initializes 3 sandbox accounts and **2,520 daily USD billing rows** (90 UTC days).
  - Automatically detects **6 canonical statistical anomalies** (2 AWS, 2 Azure, 2 GCP).
  - Seeds **18 resource inventory records** + daily telemetry → **14 valid recommendations** (`\$972.00/mo` deduplicated savings).
  - Creates one optional sample monthly guardrail budget (`\$5,000.00`).

## 3. Executive Dashboard (0:55 – 1:30)

- Point out the 4 KPIs answer: MTD spend, forecasted month-end, conditional monthly savings, and open valid anomalies — **explicitly never summed together**.
- Highlight the 30-day multi-cloud Recharts trend (missing days stay gaps, never fabricated zeros), provider distribution, top services, budget health with overlap caveat, and priority FinOps Advisor queue.
- Toggle light/dark mode quickly to show theme consistency.

## 4. Cost Explorer & Forecast (1:30 – 2:10)

- Click **Cost Explorer** → filter by `AWS` → show URL-synced filters, stacked trend granularity (`daily`/`weekly`), treemap, variance waterfall (exact-cent reconciliation), and `Unallocated` tag handling.
- Click a service (e.g., `EC2`) to drill into Investigation view and trigger **Export breakdown** CSV (formula-injection protected via `safeCsvCell`).
- Open **Forecast** → explain `recent-seven-complete-calendar-days-v1`: completed-day MTD + rounded 7-day run rate × remaining calendar days (excludes partial today; marks insufficient coverage unavailable instead of fabricating zero).

## 5. Budgets & Alerts (2:10 – 2:45)

- Open **Budgets** → show exact BigInt basis-point threshold checks (`50%`, `80%`, `100%`), `NO_DATA` vs `ON_TRACK`/`WARNING`/`REACHED`/`EXCEEDED`, and separate `forecastRisk`.
- Mention immutable `BudgetPeriod` snapshots preserve prior months' limits and `BudgetAlert` uses a unique compound index so concurrent syncs never duplicate alerts.
- Open **Alerts** → show unread badge sync and mark an alert read.

## 6. Statistical Anomaly Investigation (2:45 – 3:25)

- Open **Anomalies** → click a `HIGH`/`CRITICAL` spike.
- Explain `rolling-median-mad-v1`: exact half-cent integer medians + MAD, `3.5` modified z-score threshold, zero-MAD fallback, non-causal explanation, and observed region/project/team contribution breakdown.
- Acknowledge and resolve with an investigation note; note `originalEvidence` stays immutable and resolved records are never auto-reopened by identical reevaluations.

## 7. Resource Optimization & FinOps Advisor (3:25 – 4:10)

- Open **Recommendations** → explain the 3 deterministic rules (`idle-compute-v1`, `compute-rightsizing-v1`, `unattached-storage-v1`) and **overlap prevention**: idle instances also trigger rightsizing, but only the primary rule sets `includedInSavingsTotal = true`.
- Note `SIMULATED_CATALOG` pricing disclaimer, 7-day evidence freshness check, and user-reported `APPLIED` semantics (does not certify realized savings or touch cloud infra).
- Open **FinOps Advisor** → show unified priority queue combining budget variance, anomaly excess, conditional savings, and unallocated spend as **distinct monetary concepts** (deterministic read-only, not an LLM).

## 8. Architecture, Security & Testing Close (4:10 – 4:45)

- Briefly highlight: modular monolith (Express 5 + React 19 + MongoDB replica set), exact-origin CSRF + strict CSP + workspace ownership checks, **149 automated tests** (58 unit, 66 integration, 25 Playwright E2E verified green twice consecutively), `0` npm vulnerabilities, `0` leaked secrets in Git history, and honest disclosure of known single-instance limits + pending Code0 review items.
- Close with the repository link (and live URL once deployed).
