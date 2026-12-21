# CloudLedger

Cloud FinOps & Cost Optimization Platform, developed for a Software Developer Internship assessment. **Phase 1: foundation only.** The application shell shows actual API connectivity; it does not display fabricated spending or implement a dashboard.

## Prerequisites

- Node.js 24 LTS recommended (`.nvmrc`); npm 11+. The development machine uses Node 26.4.0.
- A running MongoDB instance or MongoDB Atlas connection with network access allowed.
- Git. A GitHub account is needed to publish this repository.

## Run locally

From the repository root:

```powershell
npm ci
Copy-Item server/.env.example server/.env
Copy-Item client/.env.example client/.env
```

On macOS/Linux use `cp` in place of `Copy-Item`. Set `MONGODB_URI` in `server/.env`. The template assumes an independently installed local MongoDB on port 27017. Atlas credentials belong only in the ignored environment file. Do not paste credentials into source files or shell history.

```sh
npm run dev
```

- Frontend: <http://localhost:5173>
- Backend: <http://localhost:5000/api/health>
- `npm run dev:client` and `npm run dev:server` run each workspace separately.
- Stop development processes with Ctrl+C.

The backend validates its environment, connects to MongoDB, then starts listening. An unavailable database prevents startup with a sanitized error. The frontend can start independently and displays a connection error until the backend is available. Vite proxies `/api` to port 5000; if that backend port changes, also update `client/vite.config.js` or set an absolute `VITE_API_BASE_URL` and configure `CLIENT_ORIGIN` appropriately.

If port 5173 is already occupied, free it or run the workspaces separately and use `npm run dev -w client -- --port 5174`, with `CLIENT_ORIGIN=http://localhost:5174`. The server-side `API_PROXY_TARGET` process environment variable can override Vite's proxy target; it is used only by the development tooling and contains no credentials.

## Environment

| Variable            | Location | Purpose                                                   |
| ------------------- | -------- | --------------------------------------------------------- |
| `NODE_ENV`          | server   | `development`, `test`, or `production`                    |
| `PORT`              | server   | HTTP port; default 5000                                   |
| `CLIENT_ORIGIN`     | server   | One exact browser origin; default `http://localhost:5173` |
| `MONGODB_URI`       | server   | Required MongoDB URI; never sent to the client            |
| `VITE_API_BASE_URL` | client   | Public API prefix; defaults to `/api`                     |

The server loads `server/.env` relative to the module, independent of working directory. Existing process environment values take priority. Vite values are public and embedded at build time. Restart Vite after changing them.

## Scripts and verification

```sh
npm test                   # Fast HTTP/configuration tests; no database required
npm run test:integration   # Real ephemeral MongoDB connection, read/write, failure handling
npx playwright install chromium
npm run test:e2e           # Browser + Vite + actual server entrypoint + ephemeral MongoDB
npm run lint
npm run format:check
npm run build
npm run check              # Lint, formatting, unit tests, frontend build
```

Integration and browser tests download a test-only MongoDB binary on first use and need network access/cache. They do not access the configured application database or real cloud accounts. Browser tests use dedicated ports 15000 and 15173, which must be free. `npm run format` applies formatting. Exact dependency resolutions are committed in `package-lock.json`; use `npm ci` for repeatable installation.

To serve the client build locally, run `npm run preview -w client`; to start the backend without watch mode, run `npm start`. A production web host must serve `client/dist`, provide SPA fallback to `index.html`, and forward `/api` to the backend (or build with an absolute API URL and set CORS). Vite preview is a local build preview and has no deployment role. Configure HTTPS and platform process supervision before deployment. No deployment has been performed.

## API contract

`GET /api/health` is liveness, returning HTTP 200 while the HTTP process is serving, with the current MongoDB state. Database state is reported separately; this is not a readiness endpoint.

```json
{
  "success": true,
  "message": "CloudLedger API is running",
  "data": {
    "service": "cloudledger-api",
    "status": "ok",
    "database": "connected",
    "uptime": 12,
    "timestamp": "2026-01-01T00:00:00.000Z"
  }
}
```

Example only; timestamps and uptime are generated at runtime. Errors use `{ "success": false, "message": "...", "data": null, "error": { "code": "..." } }`. Invalid JSON returns 400, oversized JSON returns 413, unknown routes return 404, and unexpected failures return a sanitized 500. The API client uses a 10-second timeout and supports cancellation.

## Repository

```text
CloudLedger/
├── .github/workflows/ci.yml
├── client/
│   ├── src/
│   │   ├── assets/ components/ context/ hooks/
│   │   ├── layouts/ pages/ services/ utils/
│   │   ├── App.jsx
│   │   ├── main.jsx
│   │   └── index.css
│   ├── tests/shell.spec.js
│   ├── .env.example
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
├── server/
│   ├── src/
│   │   ├── config/ controllers/ middleware/ models/
│   │   ├── routes/ services/ validators/ utils/ jobs/
│   │   ├── app.js
│   │   └── server.js
│   ├── tests/
│   │   ├── fixtures/start-server.js
│   │   ├── database.integration.js
│   │   └── health.test.js
│   ├── .env.example
│   └── package.json
├── docs/
│   ├── ARCHITECTURE.md
│   ├── DEVELOPMENT_LOG.md
│   └── CODE0_USAGE.md
├── eslint.config.js
├── playwright.config.js
├── package.json
└── package-lock.json
```

Reserved directories contain `.gitkeep` until their features are implemented. See [architecture](docs/ARCHITECTURE.md) for proposed entities, workflows, API boundaries, and decisions; [development log](docs/DEVELOPMENT_LOG.md) for actual verification; and [Code0 disclosure](docs/CODE0_USAGE.md).

## Git and GitHub

The local repository and first commit are part of Phase 1. GitHub Actions configuration runs lint, formatting, HTTP tests, MongoDB integration tests, build, and browser tests on pushes and pull requests. Remote execution is unverified until the repository is pushed. To publish after choosing a repository:

```sh
git remote add origin <your-github-repository-url>
git push -u origin main
```

No remote or deployment should be inferred from these instructions. Environment files, dependency folders, builds, and logs are ignored. Review staged files before any commit.

## Before Phase 2

Confirm the Phase 2 scope, organization/tenant model, authentication approach, user roles, intended cloud providers, billing data source (mock/import/provider API), currency conventions, MongoDB environment, and GitHub repository. No provider credentials are needed for Phase 1. Later phases require separate authorization and implementation.
