# Operations Runbook (Phase 10)

Practical operational procedures for the single-instance CloudLedger deployment (Render + MongoDB Atlas).

## 1. Health & Readiness Endpoints

| Endpoint                | Purpose                                       | Healthy                                                         | Unhealthy                      |
| ----------------------- | --------------------------------------------- | --------------------------------------------------------------- | ------------------------------ |
| `GET /api/health`       | Process liveness                              | `200` (`status: "ok"`, includes `database` string and `uptime`) | Process unreachable            |
| `GET /api/health/ready` | Database readiness (Render `healthCheckPath`) | `200` (`status: "ready"`, `database: "connected"`)              | `503` (`DATABASE_UNAVAILABLE`) |

Note: `GET /api/health/ready` fails closed with `503` when MongoDB disconnects or has not finished connecting. Render will withhold routing or restart the instance if readiness fails repeatedly.

## 2. Startup, Shutdown & Restarts

- **Startup order** (`server/src/server.js`): `loadConfig()` → `connectDatabase()` → `Promise.all(Model.init())` (creates all 13 models' indexes before listening) → `app.listen(port)` → optional `startDemoScheduler(config)`.
- **Graceful shutdown**: On `SIGINT` or `SIGTERM`, the scheduler is destroyed, HTTP server stops accepting new connections, active requests drain, MongoDB disconnects, and exit occurs cleanly (hard 10 s safety timeout exits with code `1`).
- **Expected cold starts (Render Free)**: After 15 minutes of inactivity, the first request wakes the container in ~30–60 s. In-flight `AuthSession`s, `CostRecord`s, budgets, alerts, anomalies, resources, and recommendations all persist in MongoDB Atlas.

## 3. Reading Logs & Diagnosing Failures

HTTP logs (`morgan`) record **method, path, status, and latency only** — never query strings, cookies, request bodies, or tokens. Structured domain logs emit JSON lines:

| Event                                                                  | Meaning                                               | Action                                                                                                       |
| ---------------------------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `sync.completed` / `sync.failed`                                       | Billing demo sync or CSV import finished/failed       | Inspect `Sync History` in UI; failed demo leases auto-expire after 5 minutes.                                |
| `budget.evaluation.completed` / `budget.evaluation.failed`             | Non-fatal post-commit budget evaluation               | Billing write already succeeded; retry from Budget detail → **Evaluate** (`POST /api/budgets/:id/evaluate`). |
| `anomaly.evaluation.completed` / `anomaly.evaluation.failed`           | Non-fatal post-commit anomaly detection               | Retry from Anomalies → **Run detection** (`POST /api/anomalies/evaluate`, max 90 completed UTC days).        |
| `optimization.evaluation.completed` / `optimization.evaluation.failed` | Non-fatal resource optimization evaluation            | Retry from Recommendations → **Re-evaluate** (`POST /api/recommendations/evaluate`).                         |
| `MongoDB connection failed...`                                         | Startup connection error (URI redacted intentionally) | Verify Atlas cluster status, user credentials, TLS, and IP allowlist.                                        |

## 4. Common Operational Procedures

### Redeploying a release

1. Verify CI passes on `main` (`.github/workflows/ci.yml`).
2. Render auto-deploys from `main` (or click **Manual Deploy → Deploy latest commit** in Render Dashboard).
3. Watch startup logs for `MongoDB connected.` and `CloudLedger API listening on port ...`, then check `GET /api/health/ready`.

### Updating environment variables / rotating secrets

1. Update the variable in **Render → Environment** (never commit secrets).
2. Rotating `JWT_SECRET` invalidates all active JWT cookies immediately (users simply sign in again).
3. Rotating `CSRF_SECRET` invalidates cached CSRF tokens (client retries once automatically on `CSRF_INVALID` or refreshes).
4. After changing `MONGODB_URI`, confirm `/api/health/ready` returns `200`.

### Rolling back to a verified commit

1. In **Render → Events / Deploys**, select the last healthy deploy and choose **Rollback to this deploy**.
2. Alternatively, revert via Git (`git revert <bad-commit>` on `main`) so CI verifies the rollback before Render deploys it.
3. Because Phase 1–10 schema changes are additive (no destructive migrations), rolling back application code generally preserves existing MongoDB data safely.

### Recovering interrupted evaluations

- **Scheduled jobs interrupted by sleep/restart**: `node-cron` runs in-process without a durable queue. After restart, any missed daily demo sync or evaluation can be triggered safely and idempotently from the UI (**Sync**, **Evaluate budget**, **Run anomaly detection**, **Re-evaluate recommendations**).
- **Stuck sync lease**: Sync locks expire automatically after **5 minutes** (`LEASE_MS`), allowing a retry to reclaim and fence out any stale worker.

## 5. Known Operational Limitations

- **Single-instance only**: `express-rate-limit` stores counters in memory, and anomaly/optimization single-flight locks (`activeWorkspaces`, `activeOptWorkspaces`) are in-memory `Set`s. Do **not** scale horizontally to multiple instances without adding a shared store (e.g., Redis) and distributed locking.
- **No distributed scheduler leader election**: Keep `DEMO_SYNC_ENABLED=false` on sleeping free plans and enabled on **at most one** always-on instance.
- **No external alerting channels**: In-app budget alerts are persisted; email/Slack/PagerDuty delivery is out of scope.
- **No automated backup script in repo**: Rely on MongoDB Atlas backup policies appropriate to your tier (M0 free tier does not include continuous point-in-time backups).
