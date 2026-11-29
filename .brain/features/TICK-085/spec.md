# EARS Specification: FE-TEST: separar la suite E2E mock de la integración real y cubrir vistas, fetch y mutations contra backend

- **Ticket**: .agents/tickets/backlog/TICK-085-forge-front-fe-test-e2e-live-vistas-fetch-mutations.md
- **Source Ticket**: .agents/tickets/backlog/TICK-085-forge-front-fe-test-e2e-live-vistas-fetch-mutations.md
- **Repository**: forge-front
- **Domain**: forge-front
- **Producer Contract**: `sidecars/forge-backend/.brain/features/TICK-084/contract.md`
- **Date**: 2026-11-29
- **Format**: EARS (Easy Approach to Requirements Syntax)
- **Status**: Draft

## Context

The current Playwright suite in `forge-front` simulates both the session and the network, so it never
exercises `forge-backend`:

- `playwright.config.ts` runs a single project with `testDir: './tests/e2e'`, `workers: 1`, and a
  `webServer` that forces `NEXT_PUBLIC_ENABLE_E2E_MOCKS: 'true'`. MSW's service worker
  (`src/components/providers/MockProvider.tsx`, `src/mocks/handlers/*`) answers all GraphQL from
  `src/mocks/store/testStore.ts`.
- `tests/e2e/helpers/auth.ts` writes a fabricated session directly into `localStorage`
  (`foundly_auth_session` / `foundly_auth_user`) with `mock-access-token-jwt-test`, and sets a cookie
  named `foundly_auth_token`. The real app and middleware expect `foundly_access_token`
  (`src/middleware.ts:28`, `src/services/authService.ts:185`), so the bypass is already inconsistent
  with production.
- Specs assert mock-only seed data (`Café Molido Premium 500g`, `Distribuidora Mayorista Test C.A.`)
  from `src/mocks/store/testStore.ts`, not backend responses.
- Coverage is shallow: 6 spec files (~11 tests). `commerce.spec.ts` and `accounting.spec.ts` only assert
  the URL (`expect(page).toHaveURL(...)`), without data or mutations. There are **67** `page.tsx` routes
  under `src/app/**` and **159** GraphQL operations under `src/graphql/*.gql.ts`; almost none are
  exercised against a real backend.
- There is no guard for GraphQL `errors[]`, `HTTP 5xx`, `console.error` or `pageerror`, and no operation
  inventory, so broken fetches/mutations can pass silently.
- The client endpoint is centralized in `src/libs/graphqlClient.ts`
  (`NEXT_PUBLIC_GRAPHQL_ENDPOINT`, Bearer from `foundly_auth_session`), so a real live run is feasible
  once the environment from TICK-084 is available.

The producer contract for the live environment (endpoint discovery, CORS, real `signIn`/`me`, seeded
tenant/user/fixtures, error semantics) is defined in
`sidecars/forge-backend/.brain/features/TICK-084/contract.md`. This ticket is its consumer.

## EARS Requirements

### Ubiquitous

Requirements that always apply, without an activation condition.

- **REQ-U-001** The system SHALL provide two independent test modes — `e2e:mock` and `e2e:live` — as
  separate Playwright projects/scripts; a single run SHALL NOT mix mock and live traffic.
- **REQ-U-002** `e2e:mock` SHALL preserve the current MSW/in-memory behavior and SHALL run without a
  backend, database or Redis.
- **REQ-U-003** `e2e:live` SHALL target the TICK-084 environment through `NEXT_PUBLIC_GRAPHQL_ENDPOINT`
  and SHALL disable MSW with `NEXT_PUBLIC_ENABLE_E2E_MOCKS=false`, consistent with the producer
  contract at `sidecars/forge-backend/.brain/features/TICK-084/contract.md`.
- **REQ-U-004** Live authentication SHALL use a real `signIn` against the backend and Playwright
  `storageState`; it SHALL NOT fabricate `localStorage` sessions or auth cookies.
- **REQ-U-005** The view inventory SHALL be derived from `src/app/**/page.tsx`; every route SHALL be
  covered or explicitly listed in a committed exclusion allowlist with a written justification.
- **REQ-U-006** The operation inventory SHALL be derived from `src/graphql/*.gql.ts` (queries and
  mutations); every operation SHALL be executed at least once in `e2e:live`, or explicitly listed in a
  committed exclusion allowlist with a written justification.
- **REQ-U-007** Data assertions SHALL rely on the deterministic fixtures defined by the producer
  contract (tenant, admin user, product/SKU, partners, POS terminal, accounting data), not on mock-only
  seed strings.
- **REQ-U-008** The live suite SHALL fail a test on unexpected GraphQL `errors[]`, an `HTTP 5xx`
  response, an unexpected `console.error`, or a `pageerror`.
- **REQ-U-009** The repository documentation SHALL describe the `e2e:mock`/`e2e:live` commands, the
  required environment variables, the local prerequisites and the coverage/exclusion policy.

### Event-driven (When)

- **REQ-E-001** WHEN `e2e:live` starts, the system SHALL connect to the TICK-084 environment and
  perform a real login before visiting any authenticated route.
- **REQ-E-002** WHEN login succeeds, the system SHALL persist a valid `storageState` (including the
  `foundly_access_token` cookie used by `src/middleware.ts`) and SHALL reuse it for authenticated
  navigation.
- **REQ-E-003** WHEN visiting each covered route, the system SHALL assert the page root renders and at
  least one datum sourced from the backend is visible (or a documented empty state when the screen is
  legitimately empty).
- **REQ-E-004** WHEN a GraphQL operation is executed during the suite, the system SHALL record it in the
  operation coverage and SHALL fail if the response contains `errors[]`.
- **REQ-E-005** WHEN a critical mutation runs (product, contact, sales quote, purchase quote,
  accounting entry/adjustment, POS flow), the system SHALL re-read the resource and assert the change
  persisted, not only that the UI updated.
- **REQ-E-006** WHEN `e2e:live` finishes, the system SHALL emit a coverage report listing covered and
  excluded views and operations with their reasons.
- **REQ-E-007** WHEN an authenticated route is requested after login, the system SHALL verify the
  middleware accepts the real access token and does not redirect to `/login`.

### State-driven (While)

- **REQ-S-001** WHILE `e2e:live` runs, MSW SHALL NOT intercept any request and `forge-backend` SHALL be
  the only source of GraphQL responses.
- **REQ-S-002** WHILE `e2e:mock` runs, no backend, database or Redis SHALL be required.
- **REQ-S-003** WHILE live tests create or modify data, they SHALL operate against the seeded E2E tenant
  and SHALL isolate or clean up their own records so retries remain deterministic.
- **REQ-S-004** WHILE running in CI, the live job SHALL run separately from the mock job so a live
  failure does not block the fast mock feedback.

### Unwanted (If / Then)

- **REQ-N-001** IF the live backend or login is unavailable, THEN the suite SHALL fail fast with an
  actionable message and SHALL NOT report a false pass.
- **REQ-N-002** IF a contract fixture is missing or drifted, THEN the test SHALL fail with a message
  that names the expected identifier from the producer contract.
- **REQ-N-003** IF a GraphQL error, `console.error` or `pageerror` occurs, THEN the affected test SHALL
  fail explicitly.
- **REQ-N-004** IF a view or operation is neither covered nor allowlisted, THEN the coverage gate SHALL
  fail.
- **REQ-N-005** IF `e2e:live` is configured while MSW or a fabricated session is still active, THEN the
  suite SHALL fail a configuration guard instead of silently using mocks.
- **REQ-N-006** IF data created by a test would leak into other tests or reruns, THEN the test SHALL
  clean it up or use unique, tenant-scoped markers.

### Optional (Where)

- **REQ-O-001** WHERE a route requires a specific role or entitlement, the suite SHALL use the seeded
  admin identity (all permissions) or a documented fixture instead of inventing credentials.
- **REQ-O-002** WHERE a screen is legitimately empty, the test MAY assert the documented empty state
  instead of a data row.
- **REQ-O-003** WHERE a route needs a dynamic identifier (detail/edit pages), the test SHALL resolve it
  from seeded fixtures or create the resource through the real API first.
- **REQ-O-004** WHERE a focused run is desired, the suite SHALL support filtering by view or operation
  tags without changing the meaning of the coverage gate.
- **REQ-O-005** WHERE a CI run fails, the suite SHALL retain a trace/screenshot/report artifact for
  diagnosis.

## Acceptance criteria

- **AC-001** GIVEN the repository, WHEN `e2e:mock` runs, THEN the existing mock suite passes without a
  backend or database (maps to ticket AC-001).
- **AC-002** GIVEN the TICK-084 environment is ready, WHEN `e2e:live` runs, THEN it performs a real login
  and does not use MSW or a fabricated session (maps to ticket AC-002).
- **AC-003** GIVEN the route inventory, WHEN the coverage gate runs, THEN every `page.tsx` route is
  covered or allowlisted with a justification (maps to ticket AC-003).
- **AC-004** GIVEN the operation inventory, WHEN the coverage gate runs, THEN every operation in
  `src/graphql/*.gql.ts` is executed or allowlisted, and the gate fails on missing items or `errors[]`
  (maps to ticket AC-004).
- **AC-005** GIVEN a critical mutation, WHEN the test submits it, THEN a subsequent read proves the data
  persisted in the backend (maps to ticket AC-005).
- **AC-006** GIVEN a GraphQL error, `console.error` or `pageerror`, WHEN it occurs, THEN the test fails
  with a diagnostic (maps to ticket AC-006).
- **AC-007** GIVEN CI, WHEN the pipeline runs, THEN the live job is reproducible, separate from the mock
  job, and documented (maps to ticket AC-007).
- **AC-008** GIVEN the suite finishes, WHEN the report is produced, THEN it lists covered/excluded views
  and operations and their reasons (REQ-E-006, REQ-N-004).

## Out of scope

- Changing the backend live environment, its auth substitution or its seeds: delivered by TICK-084.
- Fixing product bugs discovered by the suite; each real defect becomes a new ticket (via
  `/cross-analyze` if it crosses sidecars).
- `foundly-pos` end-to-end coverage.
- Performance, load or accessibility testing.
- Replacing `e2e:mock`; it remains a fast regression layer.

## Assumptions

- TICK-084 provides a reachable `E2E_GRAPHQL_ENDPOINT`, the deterministic `forge-e2e` tenant/admin and
  per-module fixtures (see the producer contract).
- `forge-front` reads its backend exclusively from `NEXT_PUBLIC_GRAPHQL_ENDPOINT` and toggles MSW only
  through `NEXT_PUBLIC_ENABLE_E2E_MOCKS` (`src/libs/graphqlClient.ts`,
  `src/components/providers/MockProvider.tsx`).
- The authenticated cookie name is `foundly_access_token` (`src/middleware.ts:28`).
- The current inventory is **67** `page.tsx` routes and **159** GraphQL operations; these are the
  baselines for the coverage gate.
- Playwright 1.65 supports separate projects/`webServer` entries and `storageState` reuse.
- The seeded admin identity has every permission and the `forge-e2e` tenant has all feature modules
  active, so authorization does not require extra product setup.

## Open questions

- Which routes are legitimately excluded from live coverage (for example `platform-admin` requiring
  elevation, onboarding requiring an unprovisioned user, or email/verify/reset flows requiring external
  tokens)? The plan must enumerate them in the allowlist.
- How should operations with external side effects or special preconditions be covered (BCV refresh,
  email verification/reset, platform elevation, destructive deletions)? Exclude with justification or
  stage them with fixtures?
- Should operation coverage be enforced from the TypeScript operation registry at runtime, or from a
  committed manifest diffed in CI?
- Should the live suite become the default CI gate or stay a separate opt-in job while `e2e:mock` remains
  the fast default?
- What is the cleanup strategy for mutations against the shared seeded tenant: per-test unique markers,
  explicit teardown calls, or environment reset per run?
