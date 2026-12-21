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

## Phase 2 — 2026-12-21

### Scope and design authorization

Inspected the committed Phase 1 repository, README, architecture, tests and existing app shell before implementation. The initial working tree was clean at `349350a`. No Stitch exports were present. After being asked for the approved design location, the user confirmed that no design existed, requested MCP setup and delegated design creation.

Configured Google Stitch MCP using an environment-backed header, verified initialization with HTTP 200, created a private CloudLedger project and generated both authentication screens plus a shared design system. Exported the real HTML/PNG/design-system artifacts and exact prompt under `docs/design/stitch`. The user-level and project-local Codex configuration reference an environment variable only. See `docs/design/STITCH_USAGE.md` for real project/screen IDs. The supplied API credential was stored only in the local user environment; rotation was recommended because it had been posted in chat. No rotation is claimed.

### Implemented

- User and Workspace schemas with a unique normalized email and a single-owner workspace relationship; AuthSession persists immediate revocation and expiry.
- Atomic transaction creates the user, workspace and session. MongoDB replica-set/Atlas deployment is required. Index initialization happens before listening; initialization failures are sanitized and startup failures close the database connection.
- bcrypt cost 12; strict Zod input validation; bounded names, email and 12-character/72-byte password policy; duplicate-email conflict handling including concurrent requests.
- JWT HTTP-only cookies with pinned verification algorithm/issuer/audience/expiry; host-only, SameSite Lax, Secure and host prefixes in production.
- Signed double-submit CSRF through `csrf-csrf`, bound to the JWT or a random pre-login visitor cookie; exact Origin and JSON checks; rotation after authentication.
- Registration, login, logout, current-user and current-workspace endpoints, plus documented `GET /api/auth/csrf` bootstrap.
- Reusable authentication and workspace authorization middleware; persisted user relationship and owner filter determine scope, independent of frontend IDs.
- IP rate limits, no-store auth responses, sanitized failures and allowlisted response DTOs. No password hash or raw JWT returned in API JSON.
- Stitch-based reusable auth layout/fields/brand, locally bundled Inter, Tailwind tokens, responsive login/registration and password visibility controls.
- Auth context, protected and guest route boundaries, refresh restoration, real loading/validation/network/conflict/rate-limit behavior, CSRF refresh/retry and logout.
- Protected dashboard shell only. Public Phase 1 overview/health behavior and the original Phase 1 tests were retained.
- Local environment setup script that generates random secrets without overwriting nonempty values or printing secrets; templates, README, architecture, Code0 disclosure and CI workflow updated.

### Verification performed

Local environment: Windows, Node 26.4.0, npm 11.17.0. Node 24 LTS remains the documented target and CI configuration; remote CI was not run.

| Check                               | Actual result                                                                                                                                                                                               |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm test`                          | 11/11 passed: 5 new validation/configuration tests and all 6 original Phase 1 HTTP/configuration tests.                                                                                                     |
| `npm run test:integration`          | 18/18 passed: 16 authentication/security/persistence cases and both original Phase 1 database checks.                                                                                                       |
| `npm run test:e2e`                  | 13/13 passed; final run completed in 24.1 seconds with successful teardown. Includes 9 auth cases plus all 4 unchanged Phase 1 browser tests.                                                               |
| `npm run lint`                      | Passed with zero warnings after final source changes.                                                                                                                                                       |
| `npm run format:check`              | Passed as part of `npm run check`; final log formatting checked separately.                                                                                                                                 |
| `npm run build`                     | Passed; compiled CSS/JS and bundled Inter assets generated in ignored `client/dist`.                                                                                                                        |
| `npm run check`                     | Passed: lint, formatting, unit/HTTP tests and production build. Startup cleanup changes were subsequently linted and checked through the actual entrypoint in browser tests.                                |
| `npm audit`                         | Zero reported vulnerabilities.                                                                                                                                                                              |
| `npm ci --ignore-scripts --dry-run` | Passed; workspace manifests and lockfile consistent.                                                                                                                                                        |
| `npm run setup:env`                 | Ran successfully; ignored local files created/updated and secret values suppressed.                                                                                                                         |
| Stitch MCP                          | Initialize HTTP 200, actual project creation/generation/export, and `codex mcp get stitch` confirmed enabled streamable HTTP with environment header.                                                       |
| Visual review                       | Viewed exported Stitch login and actual desktop login/mobile registration screenshots. Layout/palette/type hierarchy and mobile overflow reviewed; no pixel-perfect or separate user visual approval claim. |

Coverage includes successful/duplicate/concurrent registration, invalid input, correct/incorrect login, unauthenticated endpoints, valid/expired JWTs and persisted sessions, logout replay rejection, foreign workspace IDs and inconsistent ownership rejection, database reconnect persistence, missing/invalid/cross-session CSRF and origin rejection, token rotation, rate limiting and safe cookie/DTO policy. Browser checks cover end-to-end auth and refresh, duplicate/invalid/network errors, pending submission, 429 display, protected-session error recovery, CSRF retry, storage exclusions and mobile layout.

All database/browser tests used real ephemeral MongoDB processes with random test secrets. Authentication tests use a temporary replica set; no real cloud account or production database was accessed. Test services were closed after verification. Browser screenshots remain in ignored `test-results/`.

### Issues resolved

- React Hooks lint identified synchronous state updates through the restoration helper. Session loading now starts from initial state, network results update through callbacks, and retries explicitly set loading.
- Added Node globals for `.mjs` tooling scripts.
- The initial Supertest helper constructed POST requests before CSRF bootstrap had saved its cookies. Awaiting bootstrap before constructing the POST fixed the test harness; no CSRF protection was removed or bypassed.
- Replaced the generated reference's unsupported IAM/privacy claims with accurate application copy.
- Kept existing unrelated port 5173 usage undisturbed; browser tests use isolated ports 15000 and 15173.

### Boundaries and known limitations

No Phase 3 work, deployment, GitHub push or remote CI result is claimed. No Code0 extension activity occurred. This phase has one private owner/workspace per user, fixed-expiry sessions without refresh, and no email verification, recovery or MFA. Rate limiting uses an in-process store; multi-instance deployment requires a shared store and deliberate trusted-proxy settings. Production cookies require HTTPS and same-site hosting. Normal development still requires a separately available replica-set/Atlas MongoDB URI; test MongoDB is not a fallback for `npm start`.

### Git

Changes are prepared for the meaningful commit `feat: add secure workspace authentication and Stitch auth screens`. Environment files, temporary responses, binary caches and browser artifacts are excluded. The commit hash and final working-tree status are reported in the completion message. No remote is configured.
