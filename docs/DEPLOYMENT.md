# Deployment Guide (Phase 10)

CloudLedger is configured for a **single-origin Node.js deployment**: one Express service builds and serves the compiled React/Vite bundle (`client/dist`) alongside `/api/*`, backed by a MongoDB Atlas replica set. No Nginx, Redis, Kubernetes, or separate frontend host is required for the initial release.

> [!NOTE]
> Local preparation is complete (`render.yaml`, `.github/workflows/ci.yml`, `SERVE_CLIENT=true`, `TRUST_PROXY`, `/api/health/ready`). **Remote push to GitHub, MongoDB Atlas provisioning, and live Render deployment have NOT yet been executed** — follow the authorized manual steps below once you approve publication and provisioning.

## 1. Runtime & Platform Verification (as of December 2026)

| Component       | Target                                   | Status / Notes                                                                                                                                                                                                                               |
| --------------- | ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Node.js runtime | **24 LTS** (`Krypton`)                   | Pinned in `.nvmrc`, `render.yaml` (`NODE_VERSION=24`), and `.github/workflows/ci.yml`. Maintenance LTS through **April 30, 2028**. `package.json` allows `>=24 <27` (verified locally on Node `v26.4.0` and configured for Node `24` in CI). |
| Web hosting     | **Render** Web Service (`runtime: node`) | Configured in [render.yaml](../render.yaml). **Free plan** services spin down after **15 minutes of inactivity** and take **30–60 s** to cold-start.                                                                                         |
| Database        | **MongoDB Atlas** (`M0` Free or higher)  | M0 runs **MongoDB 8.0** as a 3-node replica set, supporting the multi-document ACID transactions required by registration and billing sync (`100 ops/s`, `500` concurrent connections).                                                      |

## 2. Step 1 — MongoDB Atlas Setup (Free M0)

1. Sign in to [MongoDB Atlas](https://www.mongodb.com/cloud/atlas) and create a dedicated project (e.g., `CloudLedger`).
2. Create an **M0 Free** cluster (replica set, TLS enabled by default, MongoDB 8.0). Do **not** upgrade to a paid tier unless explicitly approved.
3. **Database Access**: create a dedicated user (e.g., `cloudledger_app`) with a strong generated password and **read/write access to the `cloudledger` database only** (`readWrite@cloudledger`) — never `atlasAdmin`.
4. **Network Access**:
   - Prefer adding Render's static outbound IP ranges if available on your plan.
   - Because Render Free services use dynamic outbound IPs, allowing `0.0.0.0/0` may be required strictly for the public demo cluster. **Security tradeoff**: restrict credentials tightly, keep TLS enabled, monitor Atlas access logs, and **never store personal or real production billing data** in the demo database.
5. Copy the SRV connection string (`mongodb+srv://<user>:<password>@<cluster>.mongodb.net/cloudledger?retryWrites=true&w=majority`). Never commit it or paste it into chat/docs.

## 3. Step 2 — Generate Production Secrets

Generate two **different** 64-character hex secrets locally (never print them into committed files or logs):

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Run twice: once for `JWT_SECRET`, once for `CSRF_SECRET`.

## 4. Step 3 — Production Environment Variables

Only real validated variables read by `server/src/config/env.js`:

| Variable            | Value in Production                                                           | Secret? |
| ------------------- | ----------------------------------------------------------------------------- | ------- |
| `NODE_ENV`          | `production`                                                                  | No      |
| `PORT`              | Injected automatically by Render                                              | No      |
| `NODE_VERSION`      | `24`                                                                          | No      |
| `SERVE_CLIENT`      | `true` (serves `client/dist` SPA from Express)                                | No      |
| `TRUST_PROXY`       | `1` (Render terminates TLS behind one proxy hop)                              | No      |
| `CLIENT_ORIGIN`     | `https://<your-service>.onrender.com` (exact origin, **no trailing slash**)   | No      |
| `MONGODB_URI`       | Atlas SRV URI for `cloudledger` DB                                            | **Yes** |
| `JWT_SECRET`        | 64+ char random hex                                                           | **Yes** |
| `CSRF_SECRET`       | Different 64+ char random hex                                                 | **Yes** |
| `AUTH_TTL_SECONDS`  | `3600` (allowed: `300`–`86400`)                                               | No      |
| `DEMO_SYNC_ENABLED` | `false` on free sleeping instances (`true` only on always-on single instance) | No      |
| `DEMO_SYNC_CRON`    | `0 2 * * *` (UTC)                                                             | No      |

> [!WARNING]
> **Never** set `TEST_AUTH_RATE_LIMIT_MAX` in production (it is already ignored whenever `NODE_ENV !== 'test'`, and should remain omitted).

## 5. Step 4 — Render Deployment (Blueprint or Manual)

1. Push the verified `main` branch to GitHub (confirming repo visibility first; `KartikMandake/CloudLedger` is currently `PRIVATE`).
2. In Render, choose **New → Blueprint** and connect the repository so it detects [render.yaml](../render.yaml):
   - **Build command**: `npm ci --include=dev && npm run build` _(devDependencies are explicitly included so Vite and Tailwind build `client/dist` even though `NODE_ENV=production` is set)._
   - **Start command**: `npm start`
   - **Health check path**: `/api/health/ready`
   - **Plan**: `free` (no paid plan selected without explicit approval)
3. Populate the four `sync: false` secrets/values in Render's Environment tab (`CLIENT_ORIGIN`, `MONGODB_URI`, `JWT_SECRET`, `CSRF_SECRET`).
4. Trigger deploy and inspect build + startup logs for:
   - `MongoDB connected.`
   - `CloudLedger API listening on port <PORT>`
   - Zero secrets, URIs, or stack traces printed.
5. Verify health endpoints:
   - `GET https://<your-service>.onrender.com/api/health` → `200` (`status: "ok"`)
   - `GET https://<your-service>.onrender.com/api/health/ready` → `200` (`status: "ready"`, `database: "connected"`)

## 6. Post-Deployment Smoke Test Checklist

Run against a fresh isolated demo user (no aggressive load testing on public/shared hosting):

- [ ] HTTPS loads `/` with valid TLS and expected security headers (`CSP`, `X-Frame-Options: DENY`, `HSTS`, `Permissions-Policy`).
- [ ] Register & log in; confirm `__Host-` Secure HttpOnly `SameSite=Lax` cookies and zero tokens in `localStorage`/`sessionStorage`.
- [ ] Refresh `/dashboard` and navigate directly to `/analytics`, `/forecast`, `/budgets`, `/anomalies`, `/recommendations`, `/advisor`.
- [ ] Unknown API route (`/api/does-not-exist`) returns JSON `404`, not HTML.
- [ ] Run **Explore demo workspace**: confirm billing (`2,520`), anomalies (`6`), resources (`18`), recommendations (`14` valid, `\$972.00/mo`), and sample budget.
- [ ] Test Cost Explorer filter + CSV export, Forecast, Budget alert read, Anomaly resolve, Recommendation status update, Advisor, dark mode, mobile (`390x844`), and logout revocation.
- [ ] Confirm browser console has zero CSP or JS errors.

## 7. Free-Tier Operational Caveats

- **Sleep behavior**: Free Render instances spin down after 15 minutes of inactivity; scheduled `node-cron` jobs (`DEMO_SYNC_ENABLED`) do **not** run while asleep and should remain `false` on the free tier. Users initialize and sync demo data interactively from the UI.
- **Process-local limits**: Rate limiters and evaluation locks live in memory; run **one** instance.
- **Alternative split hosting**: Same-site subdomains (e.g., `app.example.com` + `api.example.com`) work with `SameSite=Lax` if configured with `CLIENT_ORIGIN` and `VITE_API_BASE_URL`, but unrelated cross-site domains are **not** supported.
