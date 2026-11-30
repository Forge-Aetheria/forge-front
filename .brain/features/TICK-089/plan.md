# Technical Plan: FE-TEST: aserciones profundas de datos reales por vista en la suite live

- **Ticket**: .agents/tickets/backlog/TICK-089-forge-front-fe-test-aserciones-profundas-por-vista.md
- **Repository**: forge-front
- **Domain**: forge-front
- **Spec**: `.brain/features/TICK-089/spec.md`
- **Date**: 2026-11-29

## Summary

The live view suite (`tests/e2e/live/views.smoke.spec.ts`) currently only proves that each route
renders and does not emit guard errors. It never asserts business data. The coverage gate
(`scripts/check-e2e-coverage.ts`) only compares executed vs allowlisted routes, so a view with empty or
wrong data passes. This plan introduces a declarative per-view expectations manifest, resolves its
fixture references to the TICK-084 deterministic fixtures, makes the smoke assert one real backend
datum (or a justified empty state), extends the gate/report to enforce assertion coverage, and closes
the dynamic sales-route gap left by TICK-087.

Requirement coverage:

- `REQ-U-001/002/003/004` → new `views.assertions.json` + gate + report.
- `REQ-U-005` → existing guard in `helpers/fixtures.ts` unchanged.
- `REQ-U-006` → fixture references resolved from `helpers/fixtures-data.ts`.
- `REQ-E-001/002` → smoke asserts data or documented empty state.
- `REQ-E-003/005` → gate/report per-view assertion status.
- `REQ-E-004/006` → `recordView` for sales routes from `sales.spec.ts`.
- `REQ-S-001/002/003` → stable fixtures; allowlist reasons preserved; `e2e:mock` untouched.
- `REQ-N-001..005` → gate fails on missing/unjustified assertions and uncovered dynamic routes.
- `REQ-O-001/002` → public/platform exclusions and explicit empty-state entries.

## Technical context

- **Stack**: Next.js (App Router) + Playwright for live E2E; TypeScript scripts run with `tsx`.
- **Files**: `tests/e2e/live/views.smoke.spec.ts`, `tests/e2e/live/helpers/{fixtures-data,fixtures,routes,coverage-store}.ts`,
  `tests/e2e/live/coverage/{views.manifest.json,views.allowlist.json,report.json,.executed.json}`,
  `scripts/check-e2e-coverage.ts`, `playwright.live.config.ts`, `tests/e2e/live/global-teardown.ts`.
- **Fixtures**: deterministic IDs/values in `helpers/fixtures-data.ts` mirroring the backend TICK-084
  contract (tenant, admin, category, template, variant, warehouse, location, customer, supplier, POS
  terminal). No `contract.md` exists for this feature.
- **Gate**: `global-teardown.ts` runs `npm run e2e:coverage` unless `E2E_SKIP_COVERAGE=1`; the script
  writes `coverage/report.json` and exits non-zero on uncovered/stale entries.
- **Commands**: `npm run e2e:live`, `npm run e2e:coverage`, `npm run e2e:mock`; `E2E_SKIP_COVERAGE=1`
  is only for local debugging.
- **Constraints**: no product changes under `src/` (tests/scripts only); prefer accessible visible
  text over new `data-testid`; deterministic, non-flaky assertions; no cross-repo seed changes.

## Architecture decisions

- **ADR-001: New adjacent `views.assertions.json` instead of extending the generated
  `views.manifest.json`.** The manifest is generated from `src/app/**/page.tsx`; adding custom fields
  would be lost on regeneration and mixes generated and hand-written data. Rejected alternative:
  embedding expectations in the manifest.
- **ADR-002: Reference fixtures by key, not literals.** Each expectation stores a fixture reference
  (e.g. `fixtureKey: "templateName"`) resolved from `fixtures-data.ts`. Avoids drift/duplication with
  the TICK-084 contract. Rejected alternative: hardcoded expected strings.
- **ADR-003: Close dynamic sales routes via `recordView` from `sales.spec.ts` (front-only).**
  `sales.spec.ts` already creates a quote, asserts its data and navigates `/sales/quotes`,
  `/sales/quotes/:id`, `/sales/quotes/:id/edit`; adding `recordView(path)` marks them covered without a
  new backend seed. Rejected alternative: add a deterministic seeded quote to the backend contract
  (cross-repo, out of this ticket).
- **ADR-004: Enforce assertion coverage in the gate, not only in the test.** The gate loads
  `views.assertions.json`, validates every covered view has an assertion or justified empty state, and
  fails otherwise. Rejected alternative: trust the smoke test alone (a missing loop entry would pass
  silently).
- **ADR-005: Assert via accessible visible text/roles; no product edits.** Use Playwright `getByText`/
  role/locator on existing markup. Rejected alternative: adding `data-testid` across views (product
  changes are out of scope); only revisit if a value is genuinely unidentifiable.

## Changes by layer

| Layer | File or module | Change |
| --- | --- | --- |
| Data / contract | `tests/e2e/live/coverage/views.assertions.json` (new) | Per-view expectations: `path`, assertion (`type: text/row/empty`, `fixtureKey` or `expected`), optional `emptyState` reason, optional `coveredBy` (e.g. `sales.spec`). |
| Helper | `tests/e2e/live/helpers/view-assertions.ts` (new) | Load the expectations manifest, resolve `fixtureKey` against `E2E_FIXTURES`, expose helpers to assert a datum/empty state and to validate entries. |
| Test (smoke) | `tests/e2e/live/views.smoke.spec.ts` | Load expectations; for each non-allowlisted route assert the declared datum or empty state after navigation; fail if an entry is missing; keep guard; `recordView`. |
| Test (sales) | `tests/e2e/live/sales.spec.ts` | Call `recordView` for `/sales/quotes`, `/sales/quotes/:id`, `/sales/quotes/:id/edit` after asserting quote data (already navigates them). |
| Gate | `scripts/check-e2e-coverage.ts` | Load `views.assertions.json`; compute `asserted`/`justifiedEmpty`; fail on covered views without assertion, dynamic routes with neither mapping nor `coveredBy`, and stale/unspecified allowlist reasons. Extend `report.json`. |
| Report | `tests/e2e/live/coverage/report.json` | Regenerated with per-view status: `data`, `empty`, `excluded(reason)`, `uncovered`, plus assertion key. |
| Allowlist | `tests/e2e/live/coverage/views.allowlist.json` | Keep only public/platform and no-fixture dynamic routes, each with a specific reason; ensure sales routes stay excluded from allowlist (covered via `recordView`). |
| Routes | `tests/e2e/live/helpers/routes.ts` | No new mapping required for sales (covered by `recordView`); keep existing mappings. |
| Product/UI | `src/**` | No changes. |
| Operations | `operations.allowlist.json` / `operations.manifest.json` | Untouched (TICK-088). |

## Cross-sidecar integration

No `contract.md` for this feature. The implementation consumes the deterministic TICK-084 fixture
contract already mirrored in `helpers/fixtures-data.ts`; no backend changes are required. If a future
dynamic route needs a new seeded entity, it must be coordinated through the TICK-084 contract in a
separate ticket (not this one).

## Testing strategy

- **Static checks**: `npm run lint`; TypeScript compile of tests/scripts (project `tsc`/existing
  tooling) where applicable.
- **Gate behavior (negative)**: temporarily remove an expectation / point it to a known-covered view and
  confirm `npm run e2e:coverage` fails with a clear message; restore it.
- **Live E2E**: run `npm run e2e:live` with the coverage gate enabled (not `E2E_SKIP_COVERAGE=1`);
  confirm:
  - every covered view asserts its data or justified empty state;
  - sales dynamic routes are recorded and reported covered via `sales.spec`;
  - `report.json` shows per-view status;
  - the gate passes.
- **Mock suite**: `npm run e2e:mock` stays green.
- **Spot verification**: for 3–5 representative views (inventory products, partners, sales quotes
  list/detail, accounting dashboard) confirm the assertion fails when the expected datum is changed.

## Risks and mitigation

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Assertions for ~49 views are laborious and flaky | Slow delivery, false failures | Use stable fixture IDs/text, prefer detail/list primary keys, group views with shared empty-state justification. |
| Fixture datum not on first page (pagination/filters) | Assertion can't find data | Navigate/filter by deterministic ID where supported or assert on detail routes with fixture IDs. |
| Sales dynamic routes skipped and uncovered | `e2e:coverage` fails | `recordView` from `sales.spec.ts` after data assertions (ADR-003). |
| Empty state accepted too broadly | Hides real regressions | Require explicit `emptyState` reason in the manifest; gate fails without it. |
| Duplicated expected values drift from fixtures | Stale assertions | Reference `fixtureKey` and resolve centrally; no literal duplication. |
| Visible text changes break assertions | Flaky tests | Prefer stable visible fields/IDs; if a value is ambiguous, document rather than edit product code. |
| Full live suite duration grows | Slow CI | Keep assertions lightweight (one datum per view); rely on existing single-worker config. |
