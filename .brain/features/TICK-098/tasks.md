# Tasks: Replace hardcoded fiscal postingDate in live accounting E2E and add negative out-of-period assertion

- **Ticket**: .agents/tickets/backlog/TICK-098-live-accounting-e2e-dynamic-fiscal-date-and-negative-guard.md
- **Repository**: forge-front
- **Plan**: `.brain/features/TICK-098/plan.md`
- **Date**: 2026-12-14

## Conventions

- Each task is atomic and verifiable.
- `[P]` means it can run in parallel with other tasks in the same block.
- Always reference the exact file path to modify.
- Mark `[x]` only when the task is implemented and verified.

## Tasks

- [x] T001 `tests/e2e/live/accounting-flows.spec.ts` Replace hardcoded `postingDate` (`'2026-11-29T00:00:00.000Z'`), `from`, and `asOf` with dynamic UTC dates anchored to the current calendar month/year (`REQ-U-001`, `REQ-E-001`).
- [x] T002 `tests/e2e/live/accounting-flows.spec.ts` Add an explicit negative assertion attempting `postJournalEntry` with an out-of-period `postingDate` (`${currentYear - 2}-01-15T00:00:00.000Z`) and asserting rejection matching `/No existe un período fiscal/i` (`REQ-N-001`).
- [x] T003 `tests/e2e/live/accounting-flows.spec.ts` Verify with `tsc --noEmit`, `npm run e2e:live`, and `npm run e2e:coverage` (0 uncovered views, 0 uncovered operations, zero changes to `forge-backend`) (`AC-001`, `AC-002`, `AC-003`).

## Dependencies

- T002 depends on T001.
- T003 depends on T002.

## Final verification

- [ ] Run `tsc --noEmit`, `npm run e2e:live`, and `npm run e2e:coverage` in `forge-front`.
- [ ] Verify spec acceptance criteria (`AC-001` through `AC-003`).
- [ ] Confirm zero modifications in `forge-backend`.
