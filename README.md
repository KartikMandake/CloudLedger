# CloudLedger

**CloudLedger** is an original multi-cloud **FinOps & Cost Optimization Platform** built with the MERN stack for the Software Developer Internship assessment.

> **Status**: Phases 1–10 implemented locally and verified (`149/149` automated tests, `0` npm vulnerabilities, `0` leaked secrets across full Git history, `0` CSP violations). Production deployment Blueprint ([render.yaml](render.yaml)) and CI/CD ([.github/workflows/ci.yml](.github/workflows/ci.yml)) are prepared. **Live public deployment and GitHub publication have not yet been executed**, and **mandatory Code0 VS Code Extension usage remains pending** (see [CODE0_USAGE.md](docs/CODE0_USAGE.md)).

## 1. Problem & Solution

Engineering teams running workloads across **AWS, Azure, and GCP** deal with inconsistent billing exports, unallocated tag spend, late-discovered cost spikes, and idle compute/storage resources.

**CloudLedger** consolidates billing ingestion, server-side MongoDB aggregation analytics, coverage-aware expenditure forecasting, monthly budget guardrails, statistical anomaly detection, resource optimization recommendations, and a deterministic FinOps Advisor into a single workspace-isolated **FinOps Control Room** — with **zero cloud-provider credentials** and **zero LLM keys** required for evaluation.

## 2. Live Demo & Screenshots

- **Live deployment URL**: _Not yet deployed publicly_ — see [DEPLOYMENT.md](docs/DEPLOYMENT.md) for Render + MongoDB Atlas instructions.
- **Screenshots below are actual local production-build captures** (`SERVE_CLIENT=true`, `client/dist` served by Express against simulated demo data):

| Executive Dashboard                                                  | Cost Explorer                                                |
| -------------------------------------------------------------------- | ------------------------------------------------------------ |
| ![Executive Dashboard](docs/screenshots/dashboard-desktop-light.png) | ![Cost Explorer](docs/screenshots/cost-explorer-desktop.png) |

| Forecasting                                           | Budget Management                                          |
| ----------------------------------------------------- | ---------------------------------------------------------- |
| ![Forecasting](docs/screenshots/forecast-desktop.png) | ![Budget Management](docs/screenshots/budgets-desktop.png) |

| Anomaly Investigation                                                 | Resource Optimization                                                  |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| ![Anomaly Investigation](docs/screenshots/anomaly-detail-desktop.png) | ![Resource Optimization](docs/screenshots/recommendations-desktop.png) |

| FinOps Advisor                                          | Mobile Executive Dashboard                                           |
| ------------------------------------------------------- | -------------------------------------------------------------------- |
| ![FinOps Advisor](docs/screenshots/advisor-desktop.png) | ![Mobile Executive Dashboard](docs/screenshots/dashboard-mobile.png) |

## 3. Core Features (Phases 1–10)

- **Workspace Auth & Isolation**: Transactional signup (`User` + `Workspace` + `AuthSession`), `bcrypt` cost 12, HS256 JWT in `HttpOnly` `SameSite=Lax` cookies (`Secure` + `__Host-` in production), revocable server sessions, signed double-submit CSRF (`csrf-csrf`), exact-origin CORS, and strict persisted ownership scoping.
- **Multi-Cloud Billing Ingestion**: AWS/Azure/GCP demo sandbox generator (**2,520 deterministic daily USD records** across 90 UTC days) and atomic all-or-nothing **CSV billing imports** with preview, conflict detection, SHA-256 deduplication, and 5-minute lease-fenced sync jobs.
- **Cost Analytics & Explorer**: Server-side MongoDB `$facet` / `$dateTrunc` aggregations for daily/weekly/monthly trends, 7 breakdown dimensions with `Unallocated` handling, Top-N/Other exact-cent reconciliation, provider/service variance waterfalls, calendar heatmap, URL-synced filters, and formula-safe CSV exports.
- **Coverage-Aware Forecasting**: Deterministic `recent-seven-complete-calendar-days-v1` run-rate model excluding the partial current UTC day and returning `INSUFFICIENT_COVERAGE` whenever required account/day observations are missing.
- **Budgets & Intelligent Alerts**: Recurring monthly UTC budgets, exact `BigInt` basis-point threshold checks (`50%`, `80%`, `100%` defaults), immutable historical `BudgetPeriod` snapshots, separate `forecastRisk`, and atomic unique-indexed `BudgetAlert` notifications.
- **Statistical Anomaly Detection**: Canonical `(account, service, UTC date)` detection using `rolling-median-mad-v1` (28d lookback, min 14 observed days, exact half-cent medians/MAD, zero-MAD fallback, monotonic dollar-excess severity bands, non-causal explanations, and contribution breakdowns).
- **Resource Optimization & FinOps Advisor**: Independent `CloudResource` / `ResourceUtilization` models (18 deterministic demo fixtures leaving the 2,520 billing rows intact), 3 rules (`idle-compute-v1`, `compute-rightsizing-v1`, `unattached-storage-v1`), overlap precedence preventing double-counted savings, live 7-day freshness checks, and a read-only deterministic Advisor keeping monetary impacts separate.
- **Unified Executive Dashboard & Onboarding**: Single `GET /api/dashboard/overview` endpoint with fault-isolated module flags, grouped navigation shell, light/dark themes, and idempotent **Explore demo workspace** onboarding.

### Explicit Accuracy & Non-LLM Disclosures

- Billing data is **simulated demo data or user-imported CSV** — no live AWS/Azure/GCP SDK connections exist.
- Forecasting uses a **deterministic 7-day run-rate methodology** (no ML/LLM, no fabricated confidence intervals).
- Anomaly detection uses **rolling median and MAD** (statistical deviation estimates, not confirmed root causes or fraud detection).
- Resource optimization uses **simulated or imported inventory & SKU catalog pricing** (`simulated-sku-catalog-v1`, not official live provider rates).
- Estimated savings are **conditional non-overlapping estimates**; user-reported `APPLIED` status never certifies realized savings.
- The **FinOps Advisor is deterministic and read-only** — it is **not** generative AI and **never autonomously mutates cloud infrastructure**.

## 4. Tech Stack & Architecture

- **Frontend**: React 19, Vite 8, React Router 7, Tailwind CSS 4, Recharts 3, Lucide icons, self-hosted `@fontsource-variable/inter`.
- **Backend**: Node.js 24 LTS (`.nvmrc`, `engines: >=24 <27`), Express 5 (ES modules), Mongoose 9, Zod 4, `bcrypt`, `jsonwebtoken`, `csrf-csrf`, `helmet`, `express-rate-limit`, `csv-parse`, `node-cron`.
- **Database**: MongoDB 8.0+ replica set (Atlas M0 or local `rs0`) for multi-document ACID transactions.
- **Testing & CI**: Node test runner (`node:test`), `supertest`, `mongodb-memory-server-core`, Playwright Chromium, ESLint 10, Prettier 3, GitHub Actions.

```mermaid
flowchart LR
  Browser["React 19 SPA (client/dist)"] -->|Same-origin HTTPS + Cookie + CSRF| Express["Express 5 API (server/)"]
  Express --> Auth["Auth / CSRF / Ownership"]
  Auth --> Modules["Billing · Analytics · Forecast · Budgets · Anomalies · Optimization · Advisor"]
  Modules --> DB[("MongoDB 8 Replica Set")]
```

Detailed diagrams (System, Runtime Deployment, Billing Sync Flow, Optimization Flow): [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## 5. Repository Structure

```text
CloudLedger/
├── .github/workflows/ci.yml   # GitHub Actions CI (Node 24 LTS)
├── render.yaml                # Single-origin Render Blueprint (free tier)
├── client/                    # React 19 + Vite 8 + Tailwind 4 + Playwright E2E
├── server/                    # Express 5 API, Mongoose models, services, unit & integration tests
├── scripts/                   # setup-env, benchmarks, local load test, Stitch helpers
└── docs/                      # Architecture, API, methodologies, security, test, perf, deployment, interview guide
```

## 6. Prerequisites & Local Setup

- **Node.js 24 LTS** recommended (`.nvmrc`, supported `>=24 <27`), **npm 11+**, Git.
- **MongoDB Atlas** or a local **MongoDB replica set** (`rs0`) — transactions are required for registration and billing commits.

```sh
npm ci
npm run setup:env
```

Set `MONGODB_URI` in the ignored `server/.env` file to your replica-set or Atlas URI (for local MongoDB: `mongod --replSet rs0 --bind_ip 127.0.0.1 --dbpath <dir>`, then `mongosh --eval "rs.initiate()"`). `npm run setup:env` generates two independent random secrets without printing them.

```sh
npm run dev
```

- App: <http://localhost:5173>
- API health: <http://localhost:5000/api/health>
- API readiness: <http://localhost:5000/api/health/ready>

### Environment Variables (`server/.env.example`)

| Variable            | Purpose                                                                        |
| ------------------- | ------------------------------------------------------------------------------ |
| `NODE_ENV`          | `development`, `test`, or `production`                                         |
| `PORT`              | HTTP listen port (default `5000`; injected by Render)                          |
| `CLIENT_ORIGIN`     | Exact allowed browser origin, no trailing slash (HTTPS required in production) |
| `MONGODB_URI`       | MongoDB replica-set / Atlas SRV URI (server-only secret)                       |
| `JWT_SECRET`        | Independent random secret, ≥ 64 chars (server-only secret)                     |
| `CSRF_SECRET`       | Different random secret, ≥ 64 chars (server-only secret)                       |
| `AUTH_TTL_SECONDS`  | Session/JWT/cookie lifetime (default `3600`, range `300`–`86400`)              |
| `DEMO_SYNC_ENABLED` | `true`/`false` (default `false`; keep `false` on sleeping free hosts)          |
| `DEMO_SYNC_CRON`    | UTC cron expression (default `0 2 * * *`)                                      |
| `TRUST_PROXY`       | `false` or explicit hop count `1`–`5` (never wildcard `true`)                  |
| `SERVE_CLIENT`      | `true` serves compiled `client/dist` SPA from Express (`/api/*` stays JSON)    |
| `VITE_API_BASE_URL` | Client public API prefix (default `/api`; never place secrets in `VITE_*`)     |

### Evaluator Guided Demo Walkthrough

1. Open `/register` and create a fresh workspace (no cloud or LLM keys needed).
2. Click **Explore demo workspace** to seed `2,520` billing rows, `6` canonical anomalies, `18` resources (`14` valid recommendations, `\$972.00/mo` deduplicated), and one optional `\$5,000.00` sample budget.
3. Follow [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md) for a 3–5 minute tour across Dashboard, Cost Explorer, Forecast, Budgets/Alerts, Anomalies, Recommendations, and FinOps Advisor.

## 7. Verification, Security & Performance

```sh
npm run lint
npm run format:check
npm test                 # Unit & HTTP contract tests (no DB required)
npm run test:integration # Real ephemeral MongoDB replica-set tests
npm run build            # Vite production bundle
npm run test:e2e         # Playwright Chromium full-stack tests
npm audit
npm run loadtest:local   # Bounded local concurrent HTTP load test
```

Latest verified results (details in [TEST_REPORT.md](docs/TEST_REPORT.md) and [PERFORMANCE_REPORT.md](docs/PERFORMANCE_REPORT.md)):

- **Automated tests**: **149/149** (`58` unit + `66` integration + `25` Playwright E2E)
- **Security**: `0` npm vulnerabilities, `0` secret matches across full reachable Git history, `0` CSP violations across 10 same-origin production routes, `Cache-Control: no-store` on all authenticated routers, `X-Frame-Options: DENY`, `Permissions-Policy`, exact-origin CSRF ([SECURITY.md](docs/SECURITY.md)).
- **Performance** (local ephemeral MongoDB, 3 accounts / 2,520 rows / 18 resources): Executive dashboard **`62.06 ms` median**, Analytics `last90` **`102.10 ms` median** (`IXSCAN`), bounded local HTTP load test **`400/400` succeeded (`0` errors)**.

## 8. Code0 Usage Disclosure

**No genuine Code0 VS Code Extension session has been completed yet in Phases 1–10.** All work was produced using Antigravity/Codex, local verification tools, and Google Stitch MCP for design exports. Do not treat Codex, Antigravity, or Stitch as Code0. See [docs/CODE0_USAGE.md](docs/CODE0_USAGE.md) for the exact pending manual review tasks required for assessment compliance.

## 9. Documentation Index

- **Architecture & API**: [ARCHITECTURE.md](docs/ARCHITECTURE.md) · [API.md](docs/API.md)
- **Methodologies**: [ANALYTICS_METHODOLOGY.md](docs/ANALYTICS_METHODOLOGY.md) · [BUDGET_METHODOLOGY.md](docs/BUDGET_METHODOLOGY.md) · [ANOMALY_METHODOLOGY.md](docs/ANOMALY_METHODOLOGY.md) · [OPTIMIZATION_METHODOLOGY.md](docs/OPTIMIZATION_METHODOLOGY.md) · [DASHBOARD_INTEGRATION.md](docs/DASHBOARD_INTEGRATION.md)
- **Quality, Security & Release**: [SECURITY.md](docs/SECURITY.md) · [TEST_REPORT.md](docs/TEST_REPORT.md) · [PERFORMANCE_REPORT.md](docs/PERFORMANCE_REPORT.md) · [PRODUCTION_READINESS.md](docs/PRODUCTION_READINESS.md)
- **Deployment & Ops**: [DEPLOYMENT.md](docs/DEPLOYMENT.md) · [OPERATIONS_RUNBOOK.md](docs/OPERATIONS_RUNBOOK.md) · [DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md) · [INTERVIEW_GUIDE.md](docs/INTERVIEW_GUIDE.md)
- **Provenance & Log**: [DEVELOPMENT_LOG.md](docs/DEVELOPMENT_LOG.md) · [CODE0_USAGE.md](docs/CODE0_USAGE.md) · [STITCH_USAGE.md](docs/design/STITCH_USAGE.md)

## 10. Known Limitations & Future Improvements

- **Limitations**: process-local rate limits & evaluation locks (single-instance deployment), free Render sleep behavior (keep `DEMO_SYNC_ENABLED=false`), single owner per workspace, simulated telemetry/SKU pricing, in-app alerts only (no email/Slack), and pending Code0 assessment activities.
- **Future improvements**: Redis-backed rate limiting & distributed locks, multi-user RBAC & workspace invitations, read-only AWS CUR / Azure Cost Management / GCP BigQuery connectors, `bulkWrite` batching for large recommendation/anomaly runs, and automated backup verification.
