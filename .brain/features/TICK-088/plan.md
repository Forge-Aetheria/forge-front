# Technical Plan: FE-TEST: profundizar la cobertura live y reducir la allowlist de operaciones

- **Ticket**: .agents/tickets/backlog/TICK-088-forge-front-fe-test-profundizar-cobertura-live.md
- **Repository**: forge-front
- **Domain**: forge-front
- **Spec**: `.brain/features/TICK-088/spec.md`
- **Date**: 2026-11-29

## Summary

The live suite executes 46 of 159 GraphQL operations; 113 are allowlisted with generic reasons. This
plan adds deterministic live flows (GraphQL via `liveGraphql`) that create and re-read data for
prioritized inventory, accounting and IAM operations, records them with `recordOperation`, removes them
from `operations.allowlist.json`, rewrites the remaining reasons to be specific, and extends the
coverage report with an operations coverage percentage and the pending list. Views/allowlist and
product code are untouched (TICK-089 owns views).

Requirement coverage:

- `REQ-U-001/002` → covered ops + specific allowlist reasons; gate rejects legacy generic text.
- `REQ-U-003` → report adds `operationsCoverage` (percentage) and `pendingOperations`.
- `REQ-U-004/005` → flows use TICK-084 fixtures, unique markers, create+re-read.
- `REQ-U-006/007` → `e2e:mock` untouched; no `src/**` changes.
- `REQ-E-001..006` → new inventory/accounting/IAM specs, `recordOperation`, allowlist removal.
- `REQ-S-001/002/003` → fixture resolution, in-flow preconditions, external ops stay allowlisted.
- `REQ-N-001..005` → gate failures, generic-reason rejection, no partial corruption, no view drift.
- `REQ-O-001/002` → optional POS extension and deeper cancel/reverse transitions where reproducible.

## Technical context

- **Stack**: Playwright live suite (`playwright.live.config.ts`), `workers: 1`, `fullyParallel: false`;
  `tsx` for the coverage script; real Next + forge-backend started by `tests/e2e/live/global-setup.ts`.
- **Helpers**: `helpers/graphql.ts` (`liveGraphql` authenticated with the storageState token, throws on
  GraphQL errors), `helpers/fixtures.ts` (guard + records page-initiated operations),
  `helpers/coverage-store.ts` (`recordOperation`, `recordView`, `.executed.json`),
  `helpers/fixtures-data.ts` (TICK-084 deterministic fixtures incl. `bcvRate`).
- **Coverage**: `operations.manifest.json` (159: 99 mutations, 60 queries),
  `operations.allowlist.json` (113 entries), `scripts/check-e2e-coverage.ts` (already extended for view
  assertions in TICK-089), `report.json` (gitignored).
- **Existing specs**: `inventory.spec.ts`, `accounting.spec.ts`, `contacts.spec.ts`, `purchases.spec.ts`,
  `sales.spec.ts`, `pos.spec.ts`, `views.smoke.spec.ts`.
- **Constraints**: deterministic seeded tenant; no new backend seeds; avoid external emails/BCV
  provider/platform admin; operations must be idempotent enough for reruns; keep suite runtime bounded.

## Architecture decisions

- **ADR-001: New domain spec files (`inventory-flows.spec.ts`, `accounting-flows.spec.ts`,
  `iam-flows.spec.ts`) instead of growing existing specs.** Rationale: traceable per-module coverage,
  isolated failures, easier allowlist mapping. Rejected alternative: append everything to existing
  specs (harder to maintain/debug).
- **ADR-002: Drive operations through `liveGraphql` with the seeded admin token.** Rationale: the
  recorder only captures page-initiated GraphQL; direct authenticated calls are deterministic and
  fast, and `recordOperation` is called explicitly. Rejected alternative: only UI-driven flows (slower,
  flaky selectors, unnecessary for operations coverage; view behavior is TICK-089).
- **ADR-003: Create preconditions inside the same flow and use unique markers.** Rationale: rely on the
  state machine (draft → post → cancel/reverse) without cross-spec ordering. Rejected alternative:
  shared fixtures mutated by multiple specs (order coupling).
- **ADR-004: Keep irreversible/external operations allowlisted; reject legacy generic reasons in the
  gate.** Rationale: auth emails, platform-admin and the external BCV provider cannot be deterministic;
  the gate must force a real justification. Rejected alternative: force-cover external effects (flaky,
  unsafe).
- **ADR-005: Report operations coverage percentage + pending list, leaving view assertions untouched.**
  Rationale: scoped metrics for follow-up; avoids overlap with TICK-089's report additions. Rejected
  alternative: single combined score (hides which dimension regressed).

## Changes by layer

| Layer | File or module | Change |
| --- | --- | --- |
| Live inventory | `tests/e2e/live/inventory-flows.spec.ts` (new) | Category/location/warehouse/UoM CRUD + reads, stock locations/quants/availability, adjustments and warehouse operations (create/validate/cancel/read) with unique markers. |
| Live accounting | `tests/e2e/live/accounting-flows.spec.ts` (new) | Accounts (create/update/deactivate/read, seed PUC), journals and journal entries (create/post/cancel/reverse/read), invoice and payment flows, credit notes, report queries (dashboard/balance/trial/P&L/ledger), company bank accounts where deterministic. |
| Live IAM | `tests/e2e/live/iam-flows.spec.ts` (new) | Roles (create/update/permissions/delete), role assignment (assign/revoke, set user roles), assignable roles read; tenant-user reads where available. Keep invite/email flows allowlisted. |
| Coverage data | `tests/e2e/live/coverage/operations.allowlist.json` | Remove newly covered operations; rewrite every remaining reason to name the module and the blocking precondition/external effect; drop the two legacy generic texts. |
| Coverage script | `scripts/check-e2e-coverage.ts` | Add `operationsCoverage` (executed / (executed+allowlisted) over manifest) and `pendingOperations` to `report.json`; reject allowlist entries whose reason matches the legacy generic strings or is empty. Keep view-assertion validation from TICK-089 intact. |
| Report | `tests/e2e/live/coverage/report.json` | Regenerated with operations percentage and pending list (gitignored; generated per run). |
| Config | `playwright.live.config.ts` | No change (`workers: 1` already sequential). |
| Product/UI | `src/**` | No changes. |
| Views | `views.smoke.spec.ts`, `views.assertions.json`, view allowlist | No changes (TICK-089). |

## Cross-sidecar integration

No `contract.md` for this feature. Flows consume the existing deterministic TICK-084 fixtures mirrored
in `helpers/fixtures-data.ts`; no backend changes or new seeds. If a prioritized operation needs a
precondition that cannot be created in-flow with current seeds, it stays allowlisted with a specific
reason (or requires a future backend contract ticket).

## Testing strategy

- **Incremental**: run each new spec alone with `E2E_SKIP_COVERAGE=1` while developing
  (`npx playwright test --config playwright.live.config.ts tests/e2e/live/<spec>.spec.ts`).
- **Coverage accounting**: after each block, confirm the newly recorded operations disappear from
  `uncovered` and that their allowlist entries were removed.
- **Full live**: `npm run e2e:live` (workers: 1) with the gate enabled; confirm operations coverage
  percentage is reported and the gate passes with 0 uncovered and no legacy generic reasons.
- **Rerun safety**: run the live suite twice locally to catch duplicate/collision issues (unique
  markers/cleanup).
- **Mock**: `npm run e2e:mock` stays green.
- **Negative gate**: temporarily re-add a covered operation to the allowlist or restore a legacy
  generic reason and confirm the gate fails; restore.

## Risks and mitigation

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Operations need preconditions not seeded | Flow can't create | Build preconditions in-flow (e.g. create draft then post/cancel); if impossible, keep allowlisted with specific reason. |
| Shared seeded tenant pollution | Other specs fail | Unique markers; create-only or self-contained data; avoid deleting shared fixtures. |
| Long suite runtime | Slow CI | Group multiple operations per flow; avoid UI-driven steps for operations coverage. |
| State-machine ordering (draft→post→cancel) | Flaky/failed transitions | Use returned IDs and assert status transitions sequentially in the same test. |
| Allowlist cleanup is large (113 entries) | Time-consuming and error-prone | Remove covered ones first; rewrite remaining reasons by module grouping (auth/platform/external/precondition) and let the gate reject the legacy generic texts. |
| Report changes conflict with TICK-089 | Merge conflicts | Extend the existing script/report additively (operations fields only); keep view assertion logic untouched. |
| External side effects | Non-determinism | Keep auth email/platform/BCV-provider operations allowlisted with explicit reasons. |
