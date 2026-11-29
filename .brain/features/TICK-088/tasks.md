# Tasks: FE-TEST: profundizar la cobertura live y reducir la allowlist de operaciones

- **Ticket**: .agents/tickets/backlog/TICK-088-forge-front-fe-test-profundizar-cobertura-live.md
- **Repository**: forge-front
- **Plan**: `.brain/features/TICK-088/plan.md`
- **Date**: 2026-11-29

## Conventions

- Each task is atomic and verifiable.
- `[P]` means it can run in parallel with other tasks in the same block.
- Always reference the exact file path to modify.
- Mark `[x]` only when the task is implemented and verified.

## Tasks

- [x] T001 [P] `tests/e2e/live/inventory-flows.spec.ts` Create deterministic inventory flows with `liveGraphql` + unique markers: category/location/warehouse/UoM create-update-delete + reads, stock locations/quants/availability, inventory adjustment create/apply, warehouse operation create/validate/cancel/read; re-read each created document and call `recordOperation` for every exercised operation. Covers REQ-U-004, REQ-U-005, REQ-E-001, REQ-E-004, REQ-E-006, REQ-S-001, REQ-S-002, REQ-O-002.
- [x] T002 [P] `tests/e2e/live/accounting-flows.spec.ts` Create deterministic accounting flows: account create/update/deactivate/read + seed PUC, journals and journal entries create/post/cancel/reverse/read, customer/supplier invoice create/post/cancel, payment register/cancel, credit note post/cancel, and report queries (dashboard/balance/trial/P&L/ledger); re-read documents and `recordOperation` each. Covers REQ-U-004, REQ-U-005, REQ-E-002, REQ-E-004, REQ-E-006, REQ-S-001, REQ-S-002, REQ-O-002.
- [x] T003 [P] `tests/e2e/live/iam-flows.spec.ts` Create deterministic IAM flows with the seeded admin: roles create/update/set-permissions/delete, role assignment assign/revoke and set user roles, assignable-roles read, tenant-user reads where available; re-read created data and `recordOperation` each. Covers REQ-U-004, REQ-U-005, REQ-E-003, REQ-E-004, REQ-E-006, REQ-S-001, REQ-S-002.
- [x] T004 `tests/e2e/live/coverage/operations.allowlist.json` Remove operations now covered by T001–T003 and rewrite every remaining reason to name the module and blocking precondition/external effect; drop the two legacy generic reason texts. Covers REQ-U-001, REQ-U-002, REQ-E-005, REQ-N-001, REQ-N-002, REQ-N-004, REQ-S-003, AC-001.
- [x] T005 `scripts/check-e2e-coverage.ts` Add `operationsCoverage` (percentage) and `pendingOperations` to `report.json`, and fail on allowlist entries with empty or legacy generic reasons; keep the TICK-089 view-assertion validation untouched. Covers REQ-U-003, REQ-N-002, AC-005.
- [x] T006 `tests/e2e/live/coverage/report.json` Run the full live suite with the gate and regenerate the report; confirm operations coverage percentage and pending list are present and the gate passes. Covers REQ-U-003, REQ-E-005, AC-004, AC-005.

## Dependencies

- T001, T002, T003 are independent and may run in parallel (separate files).
- T004 depends on T001, T002 and T003 (allowlist removal requires the flows).
- T005 depends on T004 (the gate must reject legacy text after the cleanup).
- T006 depends on T001–T005.

## Final verification

- [ ] Run `npx tsc --noEmit` and lint on the changed files.
- [ ] Run each new spec alone with `E2E_SKIP_COVERAGE=1` and confirm the expected operations are recorded.
- [ ] Run `npm run e2e:live` with the gate enabled and confirm it passes with 0 uncovered operations.
- [ ] Run the live suite a second time and confirm rerun safety (unique markers/cleanup).
- [ ] Run `npm run e2e:mock` and confirm it stays green.
- [ ] Negative check: restore a legacy generic allowlist reason and confirm the gate fails; restore the specific reason.
- [ ] Confirm `report.json` exposes the operations coverage percentage and the pending list (AC-005).
- [ ] Confirm the allowlist reduction is ≥20 operations (AC-001) and every remaining reason is specific.
- [ ] Confirm no changes to views/allowlist, view assertions, or `src/**` (scope stays in TICK-088).
