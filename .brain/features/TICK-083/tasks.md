# Tasks: FE-DATES: unificar el formato de fechas con la utilidad compartida y eliminar toLocaleString/ISO crudo

- **Ticket**: .agents/tickets/backlog/TICK-083-forge-front-fe-dates-unificar-formato-fechas-utilidad-compar.md
- **Repository**: forge-front
- **Plan**: `.brain/features/TICK-083/plan.md`
- **Date**: 2026-11-30

## Conventions

- Each task is atomic and verifiable.
- `[P]` means it can run in parallel with other tasks in the same block.
- Always reference the exact file path to modify.
- Mark `[x]` only when the task is implemented and verified.

## Tasks

- [x] T001 `src/utils/dateFormatter.ts` Add a `formatTime(value, options?)` helper (HH:mm, optional `includeSeconds`) reusing the existing `resolve` logic; export it. Covers REQ-U-001, REQ-U-003, REQ-O-001.
- [x] T002 `src/utils/dateFormatter.test.ts` Add unit cases for `formatTime` (valid ISO/Date/epoch, empty/invalid fallback). Covers REQ-U-003, AC-006.
- [x] T003 [P] `src/utils/dateFormatter.regression.test.ts` Add a static scan test that reads `src/**` and fails on `toLocaleDateString`/`toLocaleTimeString` and `new Date(...)`-adjacent `toLocaleString` outside `dateFormatter.ts`, while ignoring numeric `toLocaleString`. Covers REQ-U-006, REQ-N-001, AC-001, AC-006.
- [x] T004 [P] `src/views/inventory/InventoryDashboard.tsx`, `InventoryKardexView.tsx`, `LandedCostsListView.tsx`, `InventoryAdjustmentsView.tsx`, `InventoryDetailView.tsx` Replace date `toLocaleDateString('es-VE', …)` with `formatDate`/`formatDateTime`. Covers REQ-U-001, REQ-U-002, REQ-E-001, REQ-E-002, AC-001, AC-003.
- [x] T005 [P] `src/views/pos/shifts/POSShiftManagement.tsx`, `src/views/pos/terminal/POSTerminalView.tsx`, `POSParkedOrdersModal.tsx` Replace date/time `toLocale*` with `formatDateTime`/`formatTime`. Covers REQ-U-001, REQ-U-002, REQ-E-001, AC-003.
- [x] T006 [P] `src/views/sales/quotes/QuoteDetailView.tsx`, `QuoteMasterDetailForm.tsx`, `components/BcvRateBadge.tsx` Replace date `toLocale*` with the shared utility. Covers REQ-U-001, REQ-U-002, REQ-E-001, AC-003.
- [x] T007 [P] `src/views/purchases/quotes/PurchaseDetailView.tsx`, `components/BcvRateBadge.tsx` Replace date `toLocale*` with the shared utility. Covers REQ-U-001, REQ-U-002, REQ-E-001, AC-003.
- [x] T008 [P] `src/views/accounting/**` (chart-of-accounts, credit-notes, invoices, journal-entries, journals, payments, reports, dashboard) Replace date `toLocale*` with the shared utility; leave numeric/monetary formatting untouched. Covers REQ-U-001, REQ-U-002, REQ-U-004, REQ-E-001, AC-003, AC-005.
- [x] T009 [P] `src/views/contacts/ContactDetailView.tsx`, `src/views/home/HomeDashboardView.tsx` Replace date `toLocale*` with the shared utility. Covers REQ-U-001, REQ-U-002, REQ-E-001, AC-003.
- [x] T010 [P] `src/services/adapters/iamAdapter.ts`, `src/services/settingsService.ts`, `src/services/accountingService.ts` Return ISO instead of formatted strings; update the consuming components to format with `formatDateTime`/`formatDate` at render. Covers REQ-U-005, REQ-E-004, AC-007.

## Dependencies

- T002 depends on T001.
- T004–T010 depend on T001 (they use `formatTime` where needed).
- T003 is independent (only scans source text).
- T004, T005, T006, T007, T008, T009 and T010 may run in parallel (different files).

## Final verification

- [ ] Run `npx tsc --noEmit`.
- [ ] Run `npm run lint` on changed files.
- [ ] Run `npm run test -- src/utils` (dateFormatter unit + regression guard).
- [ ] Confirm no remaining date `toLocaleDateString`/`toLocaleTimeString`/`new Date(...).toLocaleString` outside `dateFormatter.ts` (AC-001).
- [ ] Grep for raw ISO renders of domain dates and confirm none remain (AC-002).
- [ ] Confirm numeric/monetary `toLocaleString` is unchanged (AC-005).
- [ ] Run `npm run e2e:mock` and confirm green.
- [ ] Spot-check the migrated service fields (`settingsService.creadoEn`, `iamAdapter` created date) render via the utility, not raw strings (AC-007).
