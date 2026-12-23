# Technical Plan: Replace hardcoded fiscal postingDate in live accounting E2E and add negative out-of-period assertion

- **Ticket**: .agents/tickets/backlog/TICK-098-live-accounting-e2e-dynamic-fiscal-date-and-negative-guard.md
- **Repository**: forge-front
- **Domain**: forge-front
- **Spec**: `.brain/features/TICK-098/spec.md`
- **Date**: 2026-12-14

## Summary

Replace hardcoded 2026 dates in `tests/e2e/live/accounting-flows.spec.ts` (`postingDate` on lines 168 & 207, plus `asOf` & `from` on lines 242–243) with dynamic UTC dates anchored to the current calendar month/year (matching `forge-backend/scripts/seed-accounting.ts`), and add an explicit negative assertion verifying that `postJournalEntry` rejects an entry dated outside any open fiscal period.

## Technical context

- **Stack**: TypeScript `5.9.3`, Playwright `@playwright/test`, GraphQL live helper (`tests/e2e/live/helpers/graphql.ts`).
- **Dependencies**: Ephemeral `forge-backend` Postgres 16 + Redis 7 started by `tests/e2e/live/global-setup.ts`.
- **Persistence**: Ephemeral Docker Postgres 16 seeded via `seed-e2e-fixtures.ts` / `seed-accounting.ts` (current calendar month fiscal period open).
- **Testing**: `npm run e2e:live` and `npm run e2e:coverage` in `forge-front`.
- **Constraints**: Zero changes to `forge-backend` fiscal-period validation (`AC-003`).

## Architecture decisions

- **ADR-001**: Compute `postingDate` dynamically using the current UTC date (`new Date().toISOString().slice(0, 10) + 'T00:00:00.000Z'`) and derive `from`/`asOf` from `new Date().getUTCFullYear()` rather than querying or mutating `FiscalPeriod` in the test. — *Rationale*: Matches `seed-accounting.ts`'s current-month contract without introducing extra GraphQL dependencies or weakening backend rules. *Rejected alternative*: Creating a hardcoded `2026-11` period in `seed-e2e-fixtures.ts` (brittle and hides real date drift).
- **ADR-002**: Add an explicit negative test case attempting `postJournalEntry` with `postingDate = '${currentYear - 2}-01-15T00:00:00.000Z'` and asserting rejection matching `/No existe un período fiscal/i`. — *Rationale*: Actively guards the backend's fiscal-period business rule against accidental relaxation (`REQ-N-001`).

## Changes by layer

| Layer | File or module | Change |
| --- | --- | --- |
| Live E2E Tests | `tests/e2e/live/accounting-flows.spec.ts` | Compute dynamic `postingDate`, `from`, `asOf` for the happy path (`REQ-U-001`, `REQ-E-001`) and add negative out-of-period rejection assertion (`REQ-N-001`). |

## Cross-sidecar integration

None — `forge-backend` remains unmodified (`AC-003`).

## Testing strategy

- **Manual or E2E**:
  - Run `tsc --noEmit` in `forge-front`.
  - Run `npm run e2e:live` in `forge-front` (verifying 60/60 tests pass, including both the happy-path accounting lifecycle and the negative out-of-period rejection).
  - Run `npm run e2e:coverage` in `forge-front` (verifying `52/52` views and `85/85` operations covered, exit code `0`).

## Risks and mitigation

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Timezone mismatch at month boundary between local machine and UTC | Low | Use UTC date (`toISOString().slice(0, 10)`) consistent with `seed-accounting.ts`. |
