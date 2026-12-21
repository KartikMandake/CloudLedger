# Code0 usage disclosure

No Code0 tool, service, extension, or output was used during Phase 1. No Code0 session, generated-code attribution, execution evidence, or result is claimed.

Phase 1 was implemented through the Codex coding assistant using filesystem and shell tools, npm packages, official documentation, and local verification tools. This document does not equate Codex with Code0.

If Code0 usage is required by the assessment, provide the intended product/tool, access method, allowed scope, and evidence requirements before using it in a later phase. Record actual dates, prompts/tasks, relevant outputs, human review and resulting changes when usage occurs. Never include credentials in this log.

## Phase 2

No Code0 extension was invoked during Phase 2. Actual work used Codex, npm, local automated tests and Google Stitch's remote MCP for authentication design generation and export. Stitch is not Code0. See [Stitch provenance](design/STITCH_USAGE.md) for actual project/screen identifiers, archived artifacts and configuration verification. No Code0 prompts, usage metrics, screenshots or execution results are invented.

## Phase 3

No Code0 extension was invoked. Actual activities used Codex, local npm/Node/MongoDB/Chromium verification and the configured Google Stitch MCP to generate and export four billing-workspace designs. The generation request, HTML/PNG exports and screen/file manifest are preserved under `docs/design/stitch-phase3/`. This is Stitch activity, not Code0 activity; no extension usage or metrics are fabricated.

## Phase 4 & Phase 5

No Code0 VS Code Extension session was invoked during Phase 4 or Phase 5. Phase 5 was implemented using Antigravity, local npm/Node/MongoDB/Chromium tooling, and Google Stitch remote MCP for design generation and export (`docs/design/stitch-phase5/`). Stitch is not Code0.

### Recommended manual Code0 activities (pending)

If your assessment submission requires verified Code0 VS Code Extension usage, run the following focused reviews inside VS Code with Code0, verify every finding independently, and log the actual dates/prompts/outcomes here:

1. Review exact BigInt threshold boundaries in `server/src/utils/budget.js` (`meetsThreshold`, `classifyBudgetStatus`, `warningThresholdBps`).
2. Review concurrent alert deduplication in `server/src/services/budget-evaluation.service.js` and the unique compound index on `BudgetAlert`.
3. Review workspace isolation and account-scope checks across `server/src/services/budget.service.js` and `server/src/routes/budget.routes.js`.
4. Generate additional edge-case integration tests (e.g., partial-month leap-year rollover, custom threshold sets with only `>= 100%`, and evaluation failure recovery after a transient database error).

## Phase 6

No Code0 VS Code Extension session was invoked during Phase 6. Implementation used Antigravity, local npm/Node/MongoDB/Chromium tooling, and Google Stitch remote MCP (`docs/design/stitch-phase6/`). Stitch is not Code0.

### Recommended manual Code0 activities (pending)

1. Review MAD calculation, half-cent integer scaling, and zero-MAD/zero-baseline edge cases in `server/src/utils/anomaly.js`.
2. Review anomaly persistence, atomic upserts, and concurrency-safe deduplication in `server/src/services/anomaly-detection.service.js`.
3. Review workspace isolation, ObjectId casting in aggregations, and request validation in `server/src/services/anomaly.service.js` and `server/src/validators/anomaly.validator.js`.

## Phase 7

No Code0 VS Code Extension session was invoked during Phase 7. Implementation used Antigravity, local npm/Node/MongoDB/Chromium tooling, and Google Stitch remote MCP (`docs/design/stitch-phase7/`). Stitch is not Code0.

### Recommended manual Code0 activities (pending)

1. Review `CloudResource`, `ResourceUtilization`, and `OptimizationRecommendation` schemas and unique indexes for integrity and multi-tenant isolation.
2. Review mutually exclusive savings deduplication (`includedInSavingsTotal` and precedence) in `server/src/utils/optimization.js`.
3. Review optimization rule edge cases (missing CPU/memory/network, stale inventory, unattached duration, non-separable compute costs).
4. Review resource import and optimization endpoint workspace authorization in `server/src/services/resource.service.js` and `server/src/routes/optimization.routes.js`.

## Phase 8

No Code0 VS Code Extension session occurred during Phase 8. Implementation used Antigravity, local npm/Node/MongoDB/Chromium tooling, and Google Stitch remote MCP. This remains an **outstanding mandatory assessment requirement** — complete at least 3–5 genuine Code0 VS Code Extension review sessions before final submission:

1. Statistical anomaly methodology & half-cent precision review (`server/src/utils/anomaly.js`).
2. Budget alert & recommendation deduplication concurrency review (`budget-evaluation.service.js`, `optimization.service.js`).
3. Workspace authorization & CSRF protection review (`authorize-workspace.js`, `dashboard.routes.js`).
4. Consolidated dashboard query efficiency & stale-evidence freshness fix review (`dashboard.service.js`, `optimization.service.js`).

## Phase 9

No Code0 VS Code Extension session occurred during Phase 9. All security hardening, audit verification, regression testing, CSP verification, load testing, and secret scanning used Antigravity with local npm/Node/MongoDB/Chromium tooling. Zero Code0 usage is claimed or fabricated. This remains an **outstanding mandatory assessment requirement** prior to final submission.

## Phase 10

No Code0 VS Code Extension session occurred during Phase 10. All deployment configuration (`render.yaml`, `.github/workflows/ci.yml`), screenshot captures, clean `npm ci` verification, and final documentation were completed using Antigravity and local tooling. **Zero Code0 activities have been completed across Phases 1–10.** Complete at least 3–5 genuine Code0 VS Code Extension review sessions (e.g., auth/CSRF review, DB concurrency/uniqueness review, median/MAD statistical review, dashboard query efficiency/CI review) and record real dates, prompts, outputs, verification steps, and outcomes here before final assessment submission.
