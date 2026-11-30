# EARS Specification: FE-DATES: unificar el formato de fechas con la utilidad compartida y eliminar toLocaleString/ISO crudo

- **Ticket**: .agents/tickets/backlog/TICK-083-forge-front-fe-dates-unificar-formato-fechas-utilidad-compar.md
- **Repository**: forge-front
- **Domain**: forge-front
- **Date**: 2026-11-30
- **Format**: EARS (Easy Approach to Requirements Syntax)
- **Status**: Draft

## Context

TICK-082 introduced `src/utils/dateFormatter.ts` (`formatDateTime`/`formatDate`, Luxon, locale `es-VE`,
zone `America/Caracas`, fallback `—`). Many views and services still format dates ad-hoc, producing
inconsistent locales/zones and raw ISO output. Verified evidence:

- `src/utils/dateFormatter.ts` exists and is tested (`src/utils/dateFormatter.test.ts`); it already
  preserves already-human-readable legacy strings (no `T`) unchanged.
- 226 `toLocaleString`/`toLocaleDateString`/`toLocaleTimeString` occurrences exist across `src/**`,
  but many are **numeric/monetary** formatting (currency, quantities) — those are out of scope.
- Date-specific ad-hoc usages confirmed in: `views/inventory/*`, `views/pos/*`,
  `views/sales/quotes/*`, `views/purchases/quotes/*`, `views/accounting/**`, `views/contacts`,
  `views/home`, and services/adapters `iamAdapter.ts`, `settingsService.ts`, `accountingService.ts`.
- Some usages render raw ISO or browser-locale-dependent strings (`new Date(x).toLocaleDateString()`).
- `settingsService.ts:117` and `iamAdapter.ts:90` return already-formatted date strings to the UI.

Goal: route all date/time rendering through `dateFormatter.ts`, migrate formatted-string return values
to ISO and format at render, add a regression guard, and leave numeric/monetary formatting untouched.

## EARS Requirements

### Ubiquitous

- **REQ-U-001** The system SHALL render every domain date/time through `formatDateTime`/`formatDate`
  from `src/utils/dateFormatter.ts` with the default locale `es-VE` and zone `America/Caracas`.
- **REQ-U-002** The system SHALL remove every `toLocaleString`/`toLocaleDateString`/
  `toLocaleTimeString` call applied to a `Date`, ISO string or epoch **outside** `dateFormatter.ts`.
- **REQ-U-003** The system SHALL render the utility fallback (`—`) for empty, null or invalid date
  inputs, without throwing.
- **REQ-U-004** The system SHALL NOT modify numeric/monetary formatting (`toLocaleString` over numbers
  with `minimumFractionDigits`/currency options); that is out of scope.
- **REQ-U-005** The system SHALL have services/adapters return `Date` or ISO strings and format at the
  UI layer; wherever a service/ adapter currently returns a formatted string, it SHALL migrate to ISO.
- **REQ-U-006** The system SHALL provide a regression guard that fails the build/tests when a new
  ad-hoc date formatter is introduced outside the shared utility.

### Event-driven (When)

- **REQ-E-001** WHEN a view renders dates from inventory, POS, sales/purchase quotes, contacts, users
  or accounting, the system SHALL display the shared `dd/LL/yyyy HH:mm` (or `dd/LL/yyyy` for date-only)
  pattern.
- **REQ-E-002** WHEN the backend provides an ISO string, `Date` or epoch millis, the system SHALL format
  it with the shared utility in the Caracas zone.
- **REQ-E-003** WHEN a date field is empty or invalid, the system SHALL display the fallback and the
  view SHALL keep rendering.
- **REQ-E-004** WHEN a service/ adapter previously returned a formatted date string, the system SHALL
  return ISO and format at render, keeping existing consumers working.

### State-driven (While)

- **REQ-S-001** WHILE rendering a date, the system SHALL use the default locale/zone; it SHALL pass
  `zone`/`locale` only when an explicit non-Caracas/UTC rendering is required.
- **REQ-S-002** WHILE processing a value that is already human-readable (a string without `T`), the
  utility SHALL return it unchanged to avoid double formatting.
- **REQ-S-003** WHILE seconds are not required, the system SHALL use the minute-level format and enable
  `includeSeconds` only where the UI demands it.

### Unwanted (If / Then)

- **REQ-N-001** IF an ad-hoc date formatter is reintroduced outside `dateFormatter.ts`, THEN the
  regression guard SHALL fail.
- **REQ-N-002** IF a domain date is rendered as raw ISO (`YYYY-MM-DDTHH:mm…`), THEN the change SHALL be
  considered incomplete.
- **REQ-N-003** IF numeric/monetary formatting is changed, THEN this is scope drift and SHALL be
  reverted.
- **REQ-N-004** IF a formatted string is passed again to the utility, THEN it SHALL be preserved
  unchanged (no corruption).

### Optional (Where)

- **REQ-O-001** WHERE seconds are needed, the system SHALL use `includeSeconds: true`.
- **REQ-O-002** WHERE an explicit timezone (e.g. UTC) must be shown, the system SHALL pass the `zone`
  option explicitly.

## Acceptance criteria

- **AC-001** No date-formatting `toLocaleString`/`toLocaleDateString`/`toLocaleTimeString` calls remain
  outside `src/utils/dateFormatter.ts`.
- **AC-002** No view renders raw ISO (`YYYY-MM-DDTHH:mm…`) for domain dates.
- **AC-003** Inventory, POS, sales/purchase quotes, users and accounting dates use the shared
  `dd/MM/yyyy HH:mm` (or date-only) pattern.
- **AC-004** Empty/invalid dates render the fallback without breaking the view.
- **AC-005** Numeric/monetary formatting remains unchanged.
- **AC-006** `tsc`, `eslint` and tests pass; the regression guard blocks new ad-hoc formatting.
- **AC-007** Services/adapters that returned formatted dates migrate to ISO and format in the UI
  without breaking consumers.

## Out of scope

- Numeric/monetary `toLocaleString` (currency, quantities).
- BCV rate cadence/sync logic (TICK-082).
- Backend or GraphQL contract changes.
- New date helpers beyond what `dateFormatter.ts` already provides (unless needed for the migration).

## Assumptions

- `src/utils/dateFormatter.ts` is correct and covered by `src/utils/dateFormatter.test.ts`.
- `es-VE` / `America/Caracas` are the correct defaults for the product.
- The front-end repository is the only affected repository.

## Open questions

- Enforcement mechanism: a static scan test (e.g. a Jest test reading `src/**`) versus an ESLint
  `no-restricted-syntax` rule. A dedicated static test is preferred because `no-restricted-syntax`
  cannot distinguish date from numeric `toLocaleString`; confirm the preferred approach.
- Some services (accountingService) format many dates; confirm whether to migrate all return values to
  ISO or only the ones exposed to UI lists.
