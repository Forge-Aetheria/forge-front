# Tasks: FE-TEST: aserciones profundas de datos reales por vista en la suite live

- **Ticket**: .agents/tickets/backlog/TICK-089-forge-front-fe-test-aserciones-profundas-por-vista.md
- **Repository**: forge-front
- **Plan**: `.brain/features/TICK-089/plan.md`
- **Date**: 2026-11-29

## Conventions

- Each task is atomic and verifiable.
- `[P]` means it can run in parallel with other tasks in the same block.
- Always reference the exact file path to modify.
- Mark `[x]` only when the task is implemented and verified.

## Tasks

- [x] T001 `tests/e2e/live/helpers/view-assertions.ts` Create the expectations helper: types (`data`/`empty`), loader for `coverage/views.assertions.json`, resolver of `fixtureKey` against `E2E_FIXTURES`, and validation helpers (missing assertion, unjustified empty). Covers REQ-U-002, REQ-U-006, REQ-E-001, REQ-E-002, REQ-S-001.
- [x] T002 `tests/e2e/live/coverage/views.assertions.json` Create the manifest and add assertions (data or justified empty) for the inventory views (`/inventory`, products, settings, operations, kardex, adjustments). Covers REQ-U-001, REQ-U-006, REQ-E-001, REQ-E-002, REQ-N-002, REQ-N-003, REQ-O-002.
- [x] T003 `tests/e2e/live/coverage/views.assertions.json` Add assertions for every `/accounting/**` covered view (data dashboards/lists/reports or justified empty). Covers REQ-U-001, REQ-E-001, REQ-E-002, REQ-N-002, REQ-O-002.
- [x] T004 `tests/e2e/live/coverage/views.assertions.json` Add assertions for contacts (`/contacts`, `:id`, bank-accounts), sales/purchases quotes and POS (`/pos/shifts`, `/pos/terminal`). Covers REQ-U-001, REQ-E-001, REQ-E-002, REQ-N-002, REQ-O-002.
- [x] T005 `tests/e2e/live/coverage/views.assertions.json` Add assertions for `/home`, `/about`, `/profile`, `/settings` (static/content or justified empty). Covers REQ-U-001, REQ-E-002, REQ-O-001, REQ-O-002.
- [x] T006 `tests/e2e/live/views.smoke.spec.ts` Consume the expectations manifest: assert the declared datum (or empty state) after navigation, fail when an entry is missing, keep the existing guard and `recordView`. Covers REQ-U-001, REQ-U-003, REQ-U-005, REQ-E-001, REQ-E-002, REQ-N-001, REQ-N-002, REQ-O-002, AC-001, AC-004.
- [x] T007 [P] `scripts/check-e2e-coverage.ts` Load `views.assertions.json`; fail when a covered view lacks assertion/justified empty, when a dynamic route has neither mapping nor `coveredBy`, or when an allowlist reason is missing; extend `report.json` with per-view assertion status. Covers REQ-U-003, REQ-U-004, REQ-E-003, REQ-E-005, REQ-N-001, REQ-N-003, REQ-N-004, REQ-S-002, AC-004, AC-006.
- [x] T008 [P] `tests/e2e/live/sales.spec.ts` Call `recordView` for `/sales/quotes`, `/sales/quotes/:id` and `/sales/quotes/:id/edit` after asserting quote data, so the coverage gate counts them. Covers REQ-E-004, REQ-E-006, REQ-N-005, AC-003.
- [x] T009 [P] `tests/e2e/live/coverage/views.allowlist.json` Keep only public/platform and no-fixture dynamic routes with specific reasons; ensure the sales routes are not allowlisted (covered via `recordView`). Covers REQ-U-004, REQ-S-002, REQ-O-001, AC-003.
- [x] T010 `tests/e2e/live/coverage/report.json` Regenerate the report by running `npm run e2e:coverage` after the suite and commit the per-view assertion status. Covers REQ-E-005, AC-006.

## Dependencies

- T002 depends on T001.
- T003 depends on T002 (same file, sequential).
- T004 depends on T003 (same file, sequential).
- T005 depends on T004 (same file, sequential).
- T006 depends on T001 and T005.
- T007 depends on T001 (can start after the manifest shape exists; runs in parallel with T002–T006 on a different file).
- T008, T009 are independent and may run in parallel.
- T010 depends on T006, T007, T008 and T009.

## Final verification

- [ ] Run `npm run lint`.
- [ ] Run `npm run e2e:mock` and confirm green.
- [ ] Run `npm run e2e:live` with the coverage gate enabled (no `E2E_SKIP_COVERAGE=1`) and confirm it passes.
- [ ] Negative check: temporarily point one covered view's assertion to a wrong value and confirm the view test/gate fails; restore it.
- [ ] Confirm the sales dynamic views are counted as covered via `recordView` (not reported uncovered).
- [ ] Confirm every covered business view has a `data` assertion or a justified `empty` state, and every allowlist entry has a specific reason (AC-001, AC-002, AC-003).
- [ ] Confirm `report.json` shows per-view assertion status (AC-006).
- [ ] Confirm no product changes under `src/**` and no changes to operations allowlist/manifest (out of scope).
