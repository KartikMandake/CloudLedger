# Development log

## Phase 1 — 2026-12-21

### Objective

Create the CloudLedger MERN foundation only. The workspace initially contained no project files or Git repository.

### Implemented

- npm workspace monorepo, modular Express and React directories, shared linting and formatting.
- Environment validation and templates; MongoDB connection lifecycle with sanitized failures.
- Helmet, exact-origin CORS, bounded JSON, path-only HTTP logs, standard API envelopes and centralized errors.
- Health liveness endpoint and real browser connectivity status.
- React Router shell, Tailwind Vite integration, Lucide icons, reserved architecture directories; Recharts installed for future use.
- HTTP/configuration tests, ephemeral real MongoDB integration tests, browser checks and GitHub Actions configuration.
- Proposed domain model, workflows and future API documentation, with explicit Phase 1 boundaries.
- Honest Code0 usage disclosure; no Code0 usage or deployment claimed.

### Verification

Executed locally on Windows with Node 26.4.0 and npm 11.17.0:

| Check                               | Result                                                                                                                                      |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm test`                          | 6/6 passed: health envelope, security headers, CORS, 404, malformed/oversized JSON and configuration validation.                            |
| `npm run test:integration`          | 2/2 passed: real MongoDB connect/write/read/disconnect and sanitized connection failure.                                                    |
| `npm run test:e2e`                  | 4/4 passed in 9.2 seconds: live frontend/API/database connection, unknown route recovery, API outage state and mobile overflow check.       |
| `npm run lint`                      | Passed with zero warnings after final code changes.                                                                                         |
| `npm run format:check`              | Passed.                                                                                                                                     |
| `npm run build`                     | Passed; Vite generated `client/dist`.                                                                                                       |
| `npm run check`                     | Passed: lint, formatting, HTTP tests and production build. Later test-fixture changes were separately linted, formatted and browser-tested. |
| `npm ls --depth=0`                  | Passed; all workspace dependencies resolved.                                                                                                |
| Dependency audits                   | Installation audit and `npm audit --omit=dev` each reported zero vulnerabilities at execution time.                                         |
| `npm ci --ignore-scripts --dry-run` | Passed; manifest/lockfile consistency check.                                                                                                |
| Secret exclusions                   | `git check-ignore` confirms both local `.env` files, dependencies and generated build are ignored.                                          |

The browser suite starts the actual Express process entrypoint and a Vite development server against a real, temporary MongoDB 8.3.16 process. These services shut down after the suite. No local persistent or Atlas database was supplied or accessed. Node 24 is the recommended LTS target and configured CI runtime; remote CI has not run.

### Issues resolved during verification

- Updated ESLint from an npm-deprecated release to the supported major 10 after confirming plugin peer compatibility.
- Fixed browser globals in lint configuration.
- The MongoDB package postinstall download was very slow. Switched to `mongodb-memory-server-core`, so ordinary installs do not download MongoDB; tests download on demand. For this run, fetched the official archive with curl into the ignored cache; the test library verified and extracted it. The initial interrupted install was replaced by a successful install.
- Re-ran Chromium dependency installation after package installation completed; browser installation succeeded.
- The default Vite port 5173 was occupied by a pre-existing process. Isolated browser checks use ports 15000/15173 and leave unrelated processes alone.
- Playwright's shell-based Windows web-server cleanup hung after all assertions passed. Replaced it with a test setup function that manages Vite directly, starts the actual Node server process, and explicitly closes both plus MongoDB. The final browser suite exited successfully with code 0.

### Repository status

Initialized local Git on branch `main`. Phase 1 source, templates, lockfile, tests, CI configuration and documentation are included in the first foundation commit. Local `.env` files contain only development template values and remain ignored. No GitHub remote was provided; no push or remote CI/deployment result is claimed.

### Limitations and pending decisions

- No business models, authentication, provider access, cost data, or dashboard; these belong to later phases.
- Application startup requires a separately available MongoDB deployment. Test-only MongoDB is ephemeral and is never a fallback for application startup.
- GitHub remote is not supplied; remote publication, CI execution and deployment are not claimed.
- Phase 2 requirements, identity/tenant rules, currency conventions, cloud providers and billing ingestion method need confirmation.
