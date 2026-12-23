# EARS Specification: Replace hardcoded fiscal postingDate in live accounting E2E and add negative out-of-period assertion

- **Source Ticket**: .agents/tickets/backlog/TICK-098-live-accounting-e2e-dynamic-fiscal-date-and-negative-guard.md
- **Repository**: forge-front
- **Domain**: forge-front
- **Date**: 2026-12-14
- **Format**: EARS (Easy Approach to Requirements Syntax)
- **Status**: Draft

## Context

During live E2E verification (`npm run e2e:live` + `npm run e2e:coverage`) in `forge-front` against the ephemeral `forge-backend` Postgres 16 + Redis 7 environment, 59 of 60 tests passed (52/52 views covered). The sole failure occurred in `tests/e2e/live/accounting-flows.spec.ts` (lines 168 and 207), where `postingDate` is hardcoded to `'2026-11-29T00:00:00.000Z'`. Because `forge-backend/scripts/seed-accounting.ts` (lines 190-202) seeds an open `FiscalPeriod` for the current calendar month (e.g., `2026-12`), `forge-backend` rightly rejects `postJournalEntry` with `"No existe un período fiscal que cubra 2026-11-29"`, aborting the test before 10 downstream accounting operations execute.

## EARS Requirements

### Ubiquitous

- **REQ-U-001** The live accounting E2E suite (`tests/e2e/live/accounting-flows.spec.ts`) SHALL compute `postingDate` dynamically within the current UTC calendar month (`YYYY-MM-DDT00:00:00.000Z`) for happy-path journal entry creation and reversal so the suite remains deterministic across month and year transitions.

### Event-driven (When)

- **REQ-E-001** WHEN `npm run e2e:live` executes `tests/e2e/live/accounting-flows.spec.ts`, the system SHALL complete the full accounting lifecycle (`CreateAccount`, `UpdateAccount`, `GetAccount`, `CreateJournal`, `CreateJournalEntry`, `PostJournalEntry`, `GetJournalEntry`, `ReverseJournalEntry`, `CancelJournalEntry`, `DeactivateAccount`, and all accounting report queries) and pass `npm run e2e:coverage` with zero uncovered views and zero uncovered operations.

### Unwanted (If / Then)

- **REQ-N-001** IF a journal entry is created with a `postingDate` outside any open fiscal period (e.g., a prior-year date such as `2020-01-15T00:00:00.000Z`) and `postJournalEntry` is invoked, THEN `forge-backend` SHALL reject the posting with a fiscal-period error (`No existe un período fiscal`) and `tests/e2e/live/accounting-flows.spec.ts` SHALL explicitly assert this rejection.

## Acceptance criteria

- **AC-001** GIVEN the ephemeral live E2E environment seeded for the current month, WHEN `tests/e2e/live/accounting-flows.spec.ts` runs, THEN both the happy-path lifecycle test (dynamic current-month UTC `postingDate`) and the negative out-of-period rejection test pass.
- **AC-002** GIVEN a full run of `npm run e2e:live`, WHEN `npm run e2e:coverage` evaluates results, THEN 100% of active views (`52/52`) and 100% of active operations (`85/85`) are covered and exit code is `0`.
- **AC-003** GIVEN `forge-backend` fiscal-period validation logic, WHEN `TICK-098` is implemented, THEN zero changes are made to `forge-backend` fiscal-period rules.

## Out of scope

- Modifying `forge-backend` accounting validation or `seed-accounting.ts` period seeding rules.
- Changing any non-E2E application code in `forge-front`.

## Assumptions

- `forge-backend/scripts/seed-accounting.ts` continues to seed an open `FiscalPeriod` covering the current UTC date during `e2e:live` bootstrap.

## Open questions

None.
