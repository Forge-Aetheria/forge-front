# EARS Specification: FE-TEST: aserciones profundas de datos reales por vista en la suite live

- **Ticket**: .agents/tickets/backlog/TICK-089-forge-front-fe-test-aserciones-profundas-por-vista.md
- **Repository**: forge-front
- **Domain**: forge-front
- **Date**: 2026-11-29
- **Format**: EARS (Easy Approach to Requirements Syntax)
- **Status**: Draft

## Context

The live view smoke suite only proves that a route renders. In
`tests/e2e/live/views.smoke.spec.ts` each route navigates, waits for network idle, asserts it did not
redirect to `/login`, checks `body` visibility and that the body text has no "Application error"
markers, then calls `recordView`. It never compares rendered content against deterministic backend
data. The error guard in `tests/e2e/live/helpers/fixtures.ts` only catches transport/contract errors
(GraphQL `errors[]`, HTTP 5xx, `console.error`, `pageerror`).

Verified evidence:

- `tests/e2e/live/coverage/views.manifest.json` lists 67 routes generated from `src/app/**/page.tsx`.
- `scripts/check-e2e-coverage.ts` evaluates only "executed vs allowlisted" with no notion of whether a
  view asserts real data; `tests/e2e/live/coverage/report.json` stores only
  `covered/excluded/uncovered/staleAllowlist`.
- `tests/e2e/live/helpers/routes.ts` maps only `/contacts/:id` and `/inventory/products/:id`; any other
  dynamic route resolves to `null` and the smoke test calls `test.skip`.
- `tests/e2e/live/coverage/views.allowlist.json` still excludes 15 routes (auth, platform admin,
  onboarding, dynamic detail/edit routes without fixtures).
- TICK-086/TICK-087 exposed real defects only through the guard; no data assertion would have caught
  empty or wrong data.
- TICK-087 removed `/sales/quotes`, `/sales/quotes/:id` and `/sales/quotes/:id/edit` from the view
  allowlist. `/sales/quotes` is static and recorded, but the two dynamic sales routes resolve to `null`
  in `routes.ts` and are skipped without `recordView`; with no allowlist entry they would be reported
  as `uncovered` and fail `e2e:coverage`. That gap must be closed in this ticket.

Expected values must come from the deterministic fixtures already mirrored in
`tests/e2e/live/helpers/fixtures-data.ts` (producer contract of TICK-084), not from volatile data.

## EARS Requirements

### Ubiquitous

- **REQ-U-001** The system SHALL declare, for every business view covered by the live smoke, at least
  one data assertion against a deterministic backend fixture (row, cell, detail field, total or KPI)
  or an explicitly documented empty state.
- **REQ-U-002** The system SHALL keep per-view expectations in a machine-readable manifest adjacent to
  `views.manifest.json`, keyed by manifest path, with the assertion type, expected value/source and an
  optional `emptyState` justification.
- **REQ-U-003** The system SHALL make the coverage gate fail when a covered (non-allowlisted) view has
  neither a data assertion nor a justified empty state.
- **REQ-U-004** The system SHALL record in the coverage report, per view, whether it is data-asserted,
  justified-empty, excluded with reason, or uncovered.
- **REQ-U-005** The system SHALL keep the existing live guard (GraphQL `errors[]`, HTTP 5xx,
  `console.error`, `pageerror`, login redirect) active for every view.
- **REQ-U-006** The system SHALL derive expected values from `helpers/fixtures-data.ts`
  (TICK-084 deterministic contract) and stable IDs; it SHALL NOT depend on volatile or ordering-
  dependent data.

### Event-driven (When)

- **REQ-E-001** WHEN the smoke opens a covered view with a declared data assertion, the system SHALL
  assert that the expected backend datum is visible in the rendered view.
- **REQ-E-002** WHEN a view is declared as an empty state, the system SHALL assert the documented
  empty-state indicator and SHALL NOT treat an unexplained empty list as success.
- **REQ-E-003** WHEN `e2e:coverage` runs, the system SHALL fail if any manifest route is neither
  covered-and-asserted, justified-empty, nor allowlisted with a specific reason.
- **REQ-E-004** WHEN the sales quote detail/edit views are exercised, the system SHALL ensure their
  dynamic paths are counted as covered (deterministic mapping and/or explicit `recordView` from the
  spec that asserts their data), so they are not reported as uncovered.
- **REQ-E-005** WHEN the coverage report is generated, the system SHALL include each view's assertion
  status and, for exclusions, the reason.
- **REQ-E-006** WHEN a view is covered by a dedicated data spec instead of the generic smoke, the
  system SHALL record that view's path so the coverage gate counts it.

### State-driven (While)

- **REQ-S-001** WHILE asserting view data, the system SHALL rely only on deterministic fixtures from
  the TICK-084 contract and stable identifiers/text.
- **REQ-S-002** WHILE allowlist entries remain, each SHALL carry a specific reason, and the gate SHALL
  continue to fail on stale entries.
- **REQ-S-003** WHILE the `e2e:mock` suite runs, it SHALL remain independent of live expectations and
  stay green.

### Unwanted (If / Then)

- **REQ-N-001** IF a covered view declares no data assertion and no justified empty state, THEN the
  system SHALL fail the coverage gate.
- **REQ-N-002** IF the declared datum is absent or incorrect in the rendered view, THEN the view test
  SHALL fail (not merely pass on render).
- **REQ-N-003** IF an empty state is used without a documented justification, THEN the system SHALL
  fail the gate.
- **REQ-N-004** IF a dynamic route has no deterministic mapping and no justified exclusion, THEN the
  system SHALL fail rather than silently skip it.
- **REQ-N-005** IF the sales views (TICK-087) become uncovered or unlisted, THEN the gate SHALL fail.

### Optional (Where)

- **REQ-O-001** WHERE a route is public or platform-only (`/login`, `/register`, `/forgot-password`,
  `/reset-password`, `/verify-email`, `/onboarding`, `/admin-platform`, catch-all), it MAY remain
  excluded with a specific, contract-based reason.
- **REQ-O-002** WHERE a view's deterministic data is intentionally empty, the system SHALL accept it
  only with an explicit `emptyState` justification in the expectations manifest.

## Acceptance criteria

- **AC-001** GIVEN the live view suite, WHEN it runs, THEN every covered business view asserts at least
  one real backend datum (not only render), sourced from deterministic fixtures.
- **AC-002** GIVEN any view asserted as empty, WHEN reviewed, THEN its empty state is documented and
  justified in the expectations manifest.
- **AC-003** GIVEN the view allowlist, WHEN the ticket is delivered, THEN it is reduced; every remaining
  entry has a specific reason; and the sales views are covered (including the dynamic detail/edit
  paths) without being reported uncovered.
- **AC-004** GIVEN the coverage gate, WHEN a covered view lacks a declared data assertion/empty state,
  THEN `e2e:coverage` fails.
- **AC-005** GIVEN the full pipeline, WHEN `e2e:mock` and `e2e:live` (with coverage gate) run, THEN both
  stay green.
- **AC-006** GIVEN the coverage report, WHEN generated, THEN each view shows its assertion status
  (data-asserted, justified-empty, excluded with reason) and the gate ignores none silently.

## Out of scope

- Deepening operation/mutation coverage and reducing `operations.allowlist.json` — tracked in TICK-088.
- Product/UI changes under `src/`; this feature only touches `tests/e2e/live/**` and the coverage
  script/report.
- Backend seed/contract changes to add new deterministic fixtures (if a dynamic route requires a new
  seeded entity, it must be coordinated through the TICK-084 contract in a separate ticket).
- POS flows that require external effects.

## Assumptions

- The deterministic fixtures in `helpers/fixtures-data.ts` remain stable and mirrored from the
  backend TICK-084 contract; no `contract.md` exists for this feature.
- Rendered business data is findable by visible text or stable selectors already present in the views;
  adding a minimal `data-testid` is acceptable if a value is otherwise ambiguous.
- The generic smoke can delegate certain dynamic routes to dedicated specs (e.g. sales quotes) as long
  as those specs assert data and record the view for the gate.

## Open questions

- For `/sales/quotes/:id` and `/sales/quotes/:id/edit`: should we (a) add a deterministic seeded quote
  to the backend TICK-084 contract and map the routes, or (b) rely on `sales.spec.ts` asserting data
  and calling `recordView` for those paths? Option (b) keeps this ticket front-only.
- Which of the remaining dynamic routes (`/contacts/bank-accounts/:id`,
  `/inventory/operations/*/:id`, `/purchases/quotes/:id[/edit]`) can be mapped with existing
  deterministic fixtures versus needing new backend seeds?
- Should assertions prefer visible text or introduce `data-testid` conventions across views?
