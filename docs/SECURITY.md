# Security Architecture & Hardening (Phase 9)

CloudLedger is a single-owner-per-workspace MERN FinOps platform. This document records the actual security controls verified and hardened during Phase 9 against commit `494e096` and its Phase 9 hardening changes.

## 1. Authentication & session security

- **Password hashing**: `bcrypt` cost 12 (`server/src/services/auth.service.js`). Login checks a random dummy hash when no user matches, returning the exact same `401 INVALID_CREDENTIALS` envelope to prevent user enumeration. Passwords require 12+ characters and at most 72 UTF-8 bytes (no silent truncation, spaces preserved).
- **JWT + server-side sessions**: HS256 JWTs signed with `JWT_SECRET` (independent random secret >= 64 chars) pin `issuer: 'cloudledger'`, `audience: 'cloudledger-web'`, `sub`, `jti` (UUID referencing `AuthSession`), and bounded expiry (`AUTH_TTL_SECONDS`, 300–86400s). Every authenticated request queries `AuthSession` with `expiresAt > now` so logout revokes access immediately without waiting for MongoDB TTL cleanup.
- **No browser token storage**: React stores user/workspace state and CSRF tokens in memory only. Zero references to `localStorage` or `sessionStorage` exist across `client/src` and `server/src`.
- **Fail-closed startup**: `loadConfig` (`server/src/config/env.js`) rejects missing, placeholder, short (<64 chars), or identical `JWT_SECRET`/`CSRF_SECRET`, non-HTTPS production `CLIENT_ORIGIN`, invalid `PORT`, invalid `TRUST_PROXY`, or invalid `SERVE_CLIENT`.

## 2. Cookies, CORS, CSRF & reverse proxy

- **Cookies**: HTTP-only, host-only (no `Domain`), `Path=/`, `SameSite=Lax`. Production (`NODE_ENV=production`) enforces `Secure` and `__Host-` prefixes (`__Host-cloudledger-session`, `__Host-cloudledger-csrf`, `__Host-cloudledger-visitor`).
- **CORS**: Exact `CLIENT_ORIGIN` match with `credentials: true`. Wildcard origins are never used.
- **CSRF**: `csrf-csrf` signed double-submit cookie bound to the JWT session cookie (or random pre-login visitor cookie). All state-changing endpoints enforce exact `Origin`, `Content-Type: application/json`, and `X-CSRF-Token`. Login and registration rotate the token; logout clears all three cookies.
- **Reverse proxy (`TRUST_PROXY`)**: Default is `false` (direct headers never trusted). When deployed behind a reverse proxy, configure an explicit hop count integer `1`–`5` (`TRUST_PROXY=1`). Wildcard `true` is rejected by `loadConfig`.
- **Same-origin production option (`SERVE_CLIENT`)**: Setting `SERVE_CLIENT=true` allows Express to serve the compiled `client/dist` SPA with fallback routing while guaranteeing unknown `/api/*` routes still return JSON `404 NOT_FOUND`.

## 3. HTTP security headers & CSP

Configured in `server/src/app.js` using `helmet` plus explicit header middleware:

| Header                      | Value / Policy                                                                                                                                                                                                                                                                                        |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Content-Security-Policy`   | `default-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; object-src 'none'; script-src 'self'; script-src-attr 'none'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data:; connect-src 'self'` (+ `upgrade-insecure-requests` in production only) |
| `X-Frame-Options`           | `DENY`                                                                                                                                                                                                                                                                                                |
| `X-Content-Type-Options`    | `nosniff`                                                                                                                                                                                                                                                                                             |
| `Referrer-Policy`           | `no-referrer`                                                                                                                                                                                                                                                                                         |
| `Permissions-Policy`        | `camera=(), microphone=(), geolocation=()`                                                                                                                                                                                                                                                            |
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains` (production only)                                                                                                                                                                                                                                               |
| `Cache-Control`             | `no-store` on all authenticated routers: `auth`, `workspaces`, `analytics`, `billing` (`cloud-accounts`, `sync-logs`, `demo`, `billing`), `budgets`, `budget-alerts`, `anomalies`, `resources`, `recommendations`, `advisor`, `dashboard`                                                             |
| `X-Powered-By`              | Disabled                                                                                                                                                                                                                                                                                              |

**CSP exception note**: `style-src 'self' 'unsafe-inline'` is retained intentionally because Recharts and React set inline style attributes for dynamic chart positioning, widths, and theme tooltips. Inter fonts are self-hosted via `@fontsource-variable/inter`; no external CDN origins are permitted.

## 4. Workspace isolation & route authorization matrix

`authorizeWorkspace` always resolves `{ _id: req.user.workspaceId, ownerId: req.user._id }` from persisted database records. Client-supplied `workspaceId` query parameters, headers, or body fields never act as authorization authority.

| Domain                    | Base path(s)                                                                       | Auth                                                      | Workspace scope                  | CSRF on mutations | Rate limit                                 |
| ------------------------- | ---------------------------------------------------------------------------------- | --------------------------------------------------------- | -------------------------------- | ----------------- | ------------------------------------------ |
| Health / Readiness        | `/api/health`, `/api/health/ready`                                                 | Public                                                    | N/A                              | N/A (GET)         | None (liveness/readiness)                  |
| Auth & CSRF               | `/api/auth/*`                                                                      | Public bootstrap/login/register; auth on `/me`, `/logout` | `authorizeWorkspace` on `/me`    | Yes (POST)        | 20/15m IP credentials; 100/15m IP general  |
| Workspace                 | `/api/workspaces/current`                                                          | Required                                                  | `authorizeWorkspace`             | N/A (GET)         | Auth general limiter                       |
| Cloud accounts & billing  | `/api/cloud-accounts*`, `/api/sync-logs`, `/api/demo/initialize`, `/api/billing/*` | Required                                                  | `workspaceId` + `requireAccount` | Yes               | 30/15m/user writes                         |
| Analytics & forecast      | `/api/analytics/*`                                                                 | Required                                                  | `workspaceId` + `requireAccount` | N/A (GET)         | 120/m/user                                 |
| Budgets & alerts          | `/api/budgets*`, `/api/budget-alerts*`                                             | Required                                                  | `workspaceId` + `requireAccount` | Yes               | 60/15m/user writes; 15/m/user evaluate     |
| Anomalies                 | `/api/anomalies*`                                                                  | Required                                                  | `workspaceId` + `requireAccount` | Yes               | 60/15m/user writes; 10/m/user evaluate     |
| Resources, recs & advisor | `/api/resources*`, `/api/recommendations*`, `/api/advisor/*`                       | Required                                                  | `workspaceId` + `requireAccount` | Yes               | 60/15m/user writes; 15/m/user evaluate     |
| Dashboard & onboarding    | `/api/dashboard/overview`, `/api/dashboard/onboarding/sample-budget`               | Required                                                  | `workspaceId`                    | Yes (POST)        | 60/m/user GET; 15/15m/user onboarding POST |

**Test-only rate limit guard**: `TEST_AUTH_RATE_LIMIT_MAX` is strictly gated on `NODE_ENV === 'test'` in `server/src/config/env.js`. Production and development ignore it completely (verified by unit test).

## 5. Input validation, error handling & logging

- Strict Zod `.strict()` schemas on every mutation and query endpoint reject unknown keys (including client-supplied `workspaceId`), control characters, non-USD currencies, unsupported providers, conflicting tag filters, oversized strings/arrays, and impossible UTC calendar dates (e.g., `2026-02-31`, hardened in Phase 9 via `isValidUtcDateKey`).
- All regex searches escape metacharacters (`escapeSearch` / `escapeRegex`). Zero usage of `$where`, `$expr`, `$function`, `eval`, `new Function`, `dangerouslySetInnerHTML`, or `innerHTML`.
- CSV imports enforce `.csv` extension, UTF-8 validity, `256 KiB` byte limit, `1000` rows, `8192` record size, and exact-cent integer parsing; CSV exports neutralize formula prefixes (`=`, `+`, `-`, `@`) via `safeCsvCell`.
- Global `errorHandler` maps malformed JSON (`400`), oversized payload > 1 MB (`413`), invalid CSRF (`403`), and escaped Mongoose `CastError` (`400`), `ValidationError` (`400`), and duplicate-key `11000` (`409`) without exposing stack traces, URIs, index names, or driver internals.
- Morgan logs method, path, status, and duration only — never query strings, bodies, headers, cookies, or secrets.

## 6. Secret scan & dependency audit

- **Tracked files**: `264` tracked files; `0` tracked `.env` files (`.env` and `.env.*` ignored except `.env.example`).
- **Full reachable Git history scan** (`8` commits, `2,353,087` bytes scanned without printing matched values): `0` matches across AWS keys, private keys, GitHub tokens, Google API keys, Slack tokens, MongoDB credential URIs, secret assignments, and Bearer JWTs.
- **`npm audit`**: `found 0 vulnerabilities`.
- **`npm ci --ignore-scripts --dry-run`**: `up to date in 3s`.

## 7. Known security & scaling limitations

- **Process-local rate limiting and single-flight locks**: `express-rate-limit` uses default in-memory storage, and `activeWorkspaces` (anomaly detection) / `activeOptWorkspaces` (optimization evaluation) are in-memory `Set`s. Multi-instance horizontal scaling requires a shared store (e.g., Redis) and distributed locking; single-instance deployment is recommended for the initial assessment release.
- **Single-owner workspace model**: Collaboration roles/invitations are not implemented; every workspace has exactly one owner.
- **No external MFA / SSO / email verification / password reset**: Out of scope for this assessment build.
- **Demo/simulated telemetry**: No live AWS/Azure/GCP SDK credentials or write permissions exist anywhere in the codebase.
