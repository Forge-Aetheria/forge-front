# Technical Plan: FE-DATES: unificar el formato de fechas con la utilidad compartida y eliminar toLocaleString/ISO crudo

- **Ticket**: .agents/tickets/backlog/TICK-083-forge-front-fe-dates-unificar-formato-fechas-utilidad-compar.md
- **Repository**: forge-front
- **Domain**: forge-front
- **Spec**: `.brain/features/TICK-083/spec.md`
- **Date**: 2026-11-30

## Summary

Standardize all date/time rendering on `src/utils/dateFormatter.ts` (`formatDateTime`/`formatDate`,
Luxon, `es-VE`/`America/Caracas`, fallback `—`), remove ad-hoc `toLocale*` date formatting from views
and services, migrate formatted-string return values to ISO, add a small `formatTime` helper for the
HH:mm-only badges, and add a static regression test that fails on new ad-hoc date formatting. Numeric
and monetary formatting is untouched.

Requirement coverage:

- `REQ-U-001/002` → replace date `toLocale*` with `formatDateTime`/`formatDate`/`formatTime`.
- `REQ-U-003` → rely on the utility fallback for empty/invalid inputs.
- `REQ-U-004` → leave numeric/monetary `toLocaleString` unchanged.
- `REQ-U-005` → services/adapters return ISO; UI formats.
- `REQ-U-006` → static scan regression test.
- `REQ-E-001..004` → consistent patterns across modules; ISO/Date/epoch input; fallback; service ISO.
- `REQ-S-001..003` → default locale/zone; preserve human strings; add `formatTime`.
- `REQ-N-001..004` → regression guard, no raw ISO, no money drift, no double formatting.
- `REQ-O-001/002` → `includeSeconds`/`zone` only when required.

## Technical context

- **Stack**: Next.js App Router + TypeScript; Luxon already a dependency (TICK-082).
- **Utility**: `src/utils/dateFormatter.ts` with `formatDateTime`, `formatDate`, `DateFormatOptions`
  (locale/zone/fallback) and `includeSeconds`; tested in `src/utils/dateFormatter.test.ts`.
- **Occurrences**: ~226 `toLocale*` calls in `src/**`; only date-related ones are in scope. Confirmed
  date usages in `views/inventory/*`, `views/pos/*`, `views/sales/quotes/*`,
  `views/purchases/quotes/*`, `views/accounting/**`, `views/contacts`, `views/home`, and in
  `services/adapters/iamAdapter.ts`, `services/settingsService.ts`, `services/accountingService.ts`.
- **Lint**: `.eslintrc.js` (next/core-web-vitals + TS + import + prettier); a
  `no-restricted-syntax` rule cannot distinguish date from numeric `toLocaleString`, so enforcement is
  a dedicated static test instead.
- **Constraints**: no backend/contract changes; no product logic changes; keep numeric formatting.

## Architecture decisions

- **ADR-001: Use `formatDateTime`/`formatDate` for dates and add a small `formatTime` for HH:mm-only
  spots.** Rationale: badges (BCV sync, POS parked orders) and shift/terminal labels only need time;
  reusing `formatDateTime` would add an unwanted date. Rejected alternative: forcing date+time
  everywhere (changes UX) or keeping `toLocaleTimeString` (breaks the rule).
- **ADR-002: Enforce via a static scan Jest test, not ESLint `no-restricted-syntax`.**
  Rationale: the test can read `src/**` and reject `toLocaleDateString`/`toLocaleTimeString` and
  `new Date(...)` followed by `toLocaleString`, while ignoring numeric `toLocaleString`. Rejected
  alternative: ESLint rule (false positives on money).
- **ADR-003: Services/adapters return ISO and format at render.** Rationale: single source of truth at
  the UI layer; avoids double formatting. Rejected alternative: keep returning formatted strings
  (inconsistent zones, hard to test).
- **ADR-004: Preserve already-human-readable legacy strings via the utility's `resolve` behavior.**
  Rationale: historical/audit strings without `T` pass through unchanged. Rejected alternative:
  re-parsing legacy strings (lossy/fragile).

## Changes by layer

| Layer | File or module | Change |
| --- | --- | --- |
| Utility | `src/utils/dateFormatter.ts` | Add `formatTime(value, options)` (HH:mm, optional `includeSeconds`) reusing `resolve`; export alongside `formatDateTime`/`formatDate`. |
| Tests (util) | `src/utils/dateFormatter.test.ts` | Add cases for `formatTime` (valid, null/invalid fallback, ISO/epoch). |
| Tests (guard) | `src/utils/dateFormatter.regression.test.ts` (new) | Static scan of `src/**` failing on `toLocaleDateString`/`toLocaleTimeString` and `new Date(...)`-adjacent `toLocaleString` outside `dateFormatter.ts`. |
| Inventory views | `src/views/inventory/{InventoryDashboard,InventoryKardexView,LandedCostsListView,InventoryAdjustmentsView,InventoryDetailView}.tsx` | Replace `toLocaleDateString('es-VE', …)` with `formatDate`/`formatDateTime`. |
| POS views | `src/views/pos/shifts/POSShiftManagement.tsx`, `src/views/pos/terminal/{POSTerminalView,POSParkedOrdersModal}.tsx` | Replace date/time `toLocale*` with `formatDateTime`/`formatTime`. |
| Sales quotes | `src/views/sales/quotes/QuoteDetailView.tsx`, `QuoteMasterDetailForm.tsx`, `components/BcvRateBadge.tsx` | Replace `toLocaleString()`/`toLocaleDateString`/`toLocaleTimeString` with the utility. |
| Purchase quotes | `src/views/purchases/quotes/PurchaseDetailView.tsx`, `components/BcvRateBadge.tsx` | Same replacement. |
| Accounting views | `src/views/accounting/**` (chart-of-accounts, credit-notes, invoices, journal-entries, journals, payments, reports, dashboard) | Replace date `toLocale*` with the utility; leave numeric formatting. |
| Contacts/home | `src/views/contacts/ContactDetailView.tsx`, `src/views/home/HomeDashboardView.tsx` | Replace date usages. |
| Services | `src/services/adapters/iamAdapter.ts`, `src/services/settingsService.ts`, `src/services/accountingService.ts` | Return ISO (`gql.createdAt`, `me.createdAt`, `new Date().toISOString()`) instead of formatted strings; update the components that render those fields to call `formatDateTime`/`formatDate`. |
| Product code | everything else under `src/**` | No other changes. |

## Cross-sidecar integration

No `contract.md` and no backend changes. This feature only standardizes presentation in `forge-front`;
the GraphQL/ISO contract from the backend is unchanged.

## Testing strategy

- **Unit**: extend `dateFormatter.test.ts` for `formatTime`; run `npm run test -- src/utils`.
- **Regression guard**: the new static test fails if any ad-hoc date formatter is reintroduced
  (AC-001, AC-006).
- **Static**: `npx tsc --noEmit` and `npm run lint` (changed files) clean.
- **Verification**: run `npm run e2e:mock` (green) and, if feasible, the live smoke for the affected
  inventory/POS/quotes views to confirm rendered dates (AC-003). Manual spot-check of the migrated
  service fields (profile `creadoEn`, IAM adapter) for raw ISO leakage (AC-002).
- **Money invariant**: grep for numeric `toLocaleString` diff unchanged (AC-005).

## Risks and mitigation

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Misclassifying numeric `toLocaleString` as date | Breaking money display | Only touch date-adjacent calls (`new Date(...)`, `.fecha`, `.createdAt`, ISO); regression test targets date patterns only. |
| Double formatting of already-formatted strings | Corrupted dates | Utility preserves strings without `T`; verify services return ISO before rendering. |
| `formatTime` change alters badge UX | Unexpected UI shift | HH:mm output identical to current `toLocaleTimeString` for es-VE. |
| Consumers of `settingsService`/`iamAdapter` formatted strings | Broken display after ISO migration | Update every consumer component in the same change; search usages of `creadoEn`/`creadoEn` before editing. |
| Raw ISO still present in some views | AC-002 failure | Cover the enumerated files; regression test blocks new raw `toISOString()` renders where applicable. |
| Large diff across ~60 files | Review burden | Group changes by module in commits/tasks; keep numeric formatting untouched. |
