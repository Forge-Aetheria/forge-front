# Technical Plan: FE-TEST: separar la suite E2E mock de la integración real y cubrir vistas, fetch y mutations contra backend

- **Ticket**: .agents/tickets/backlog/TICK-085-forge-front-fe-test-e2e-live-vistas-fetch-mutations.md
- **Repository**: forge-front
- **Domain**: forge-front
- **Spec**: `.brain/features/TICK-085/spec.md`
- **Producer Contract**: `sidecars/forge-backend/.brain/features/TICK-084/contract.md`
- **Date**: 2026-11-29

## Summary

Split the current mock-only Playwright suite into two independent modes and add a real-backend live
suite:

- `e2e:mock` keeps today's MSW/in-memory behavior (fast, no services).
- `e2e:live` boots the TICK-084 deterministic environment, authenticates with a real `signIn`,
  persists `storageState`, then drives every route and GraphQL operation against the real backend.

Coverage is enforced by committed inventories generated from `src/app/**/page.tsx` (67 routes) and
`src/graphql/*.gql.ts` (159 operations), plus explicit allowlists with reasons. A Playwright fixture
collects executed operations and network errors; a global teardown diffs the run against the inventories
and fails on gaps, GraphQL `errors[]`, `HTTP 5xx`, `console.error` or `pageerror`. Critical mutations are
re-read to prove persistence. `e2e:mock` stays the fast default CI job; `e2e:live` runs as a separate
job that depends on Docker and the backend live environment.

## Technical context

- **Stack**: Next.js 16 (App Router), React 19, TypeScript 5.9, MUI 7; Playwright `@playwright/test`
  1.65; MSW 3 for the mock mode.
- **Dependencies**: existing only (`@playwright/test`, `msw`, `tsx`, `graphql`). No new runtime
  dependency; Node 24 provides `fetch` for setup/verification helpers.
- **Persistence**: no client persistence changes. Live data comes from the TICK-084 ephemeral
  Postgres/Redis behind `E2E_GRAPHQL_ENDPOINT`; sessions use `localStorage`
  (`foundly_auth_session`/`foundly_auth_user`) and the `foundly_access_token` cookie read by
  `src/middleware.ts:28`.
- **Testing**: `e2e:mock`, `e2e:live`, `e2e:inventory` (regenerate manifests), `e2e:coverage`
  (validate run vs manifests). Quality gates: `npm run lint`, `npm run build`, `npm run e2e:mock`.
- **Constraints**: deterministic fixtures, no remote writes, fresh browser contexts per test to avoid
  stale MSW service workers, token lifetime (1h) shorter than a full run, and CI separation of mock vs
  live.

## Architecture decisions

- **ADR-001 — Two Playwright configs, one shared base.** Keep `playwright.config.ts` as the base and add
  `playwright.mock.config.ts` and `playwright.live.config.ts`; `package.json` scripts select the config.
  Rationale: prevents accidental mixing of MSW and live traffic and lets each mode define its own
  `testDir`, `webServer`, `baseURL` and `storageState`. Rejected: a single config branching on env
  (easy to misconfigure, hard to reason about).
- **ADR-002 — Live backend lifecycle via global setup/teardown.** `tests/e2e/live/global-setup.ts`
  spawns `npm run e2e:live` in `../forge-backend`, polls the GraphQL `health` query until `OK/OK`, and
  writes the endpoint to `tests/e2e/live/.state.json`; `global-teardown.ts` sends `SIGINT` and waits for
  teardown. The Next dev server is managed by the live config's `webServer`. Rationale: Playwright
  `webServer` readiness expects an HTTP 2xx GET, while the backend readiness is a GraphQL POST.
  Rejected: `webServer` array pointed at `/graphql` (GET returns 400) and a new backend HTTP endpoint
  (out of TICK-084 scope).
- **ADR-003 — Real auth via an API setup project + `storageState`.** A setup project calls `signIn` and
  `me` over HTTP with Playwright `request`, then writes `storageState` containing the
  `foundly_auth_session`/`foundly_auth_user` localStorage entries and the `foundly_access_token` cookie;
  authenticated projects depend on it. Rationale: real backend auth, fast and reused across tests.
  Rejected: UI login per test (slow, flaky) and the current fabricated session (invalid cookie name).
- **ADR-004 — Generated coverage inventories + allowlists.** `scripts/generate-e2e-inventory.ts`
  derives `views.manifest.json` from `src/app/**/page.tsx` and `operations.manifest.json` from
  `src/graphql/*.gql.ts`; `tests/e2e/live/coverage/*.allowlist.json` hold justified exclusions.
  Rationale: coverage tracks the code automatically instead of a hand-maintained list. Rejected:
  manual lists (drift) and runtime TypeScript import of operations (bundling/edge concerns).
- **ADR-005 — Network/error guard fixture + coverage collector.** A custom `test` fixture wraps
  Playwright, listens to `response`/`request`/`console`/`pageerror`, extracts GraphQL operation names
  from POST bodies, records them in a run-scoped JSON file, and fails tests on GraphQL `errors[]`,
  `HTTP 5xx`, `console.error` or `pageerror`. `global-teardown` compares the recorded set with the
  manifests/allowlists and fails the run on uncovered items. Rejected: relying on UI assertions alone
  (silent failures) and adding product telemetry hooks.
- **ADR-006 — Table-driven view smoke + module CRUD specs.** A single live spec iterates the view
  manifest (minus allowlist) and asserts root render, no login redirect and no errors; separate
  module specs exercise real mutations with persistence re-reads. Rationale: broad coverage cheaply +
  deep coverage where it matters. Rejected: one bespoke test per route (maintenance) and a purely
  generic loop (weak assertions).
- **ADR-007 — Determinism and cleanup.** Each live run uses the fresh ephemeral DB from TICK-084;
  within a run, mutations use unique suffixes (`Date.now()`/UUID) and explicit cleanup when a delete
  mutation exists; otherwise the ephemeral teardown guarantees no cross-run leakage. Rejected:
  mutating shared seeded rows in place (ordering flakiness).
- **ADR-008 — Separate CI jobs.** `e2e:mock` remains the fast default; `e2e:live` is a separate Docker
  job (manual/nightly first), publishing the Playwright HTML report and traces. Rejected: making live
  the default gate before it is proven stable.

## Changes by layer

| Layer | File or module | Change |
| --- | --- | --- |
| Config | `playwright.config.ts` | Reduce to a shared base (timeouts, reporter, artifacts); no mode-specific `webServer`. |
| Config | `playwright.mock.config.ts` (new) | `testDir: tests/e2e/mock`, keep `webServer` with `NEXT_PUBLIC_ENABLE_E2E_MOCKS=true`. |
| Config | `playwright.live.config.ts` (new) | `testDir: tests/e2e/live`, `baseURL` of the live Next server, `webServer` with `NEXT_PUBLIC_ENABLE_E2E_MOCKS=false` and `NEXT_PUBLIC_GRAPHQL_ENDPOINT`, setup project + `storageState`, `globalSetup`/`globalTeardown`. |
| Config | `package.json` | Add `e2e:mock`, `e2e:live`, `e2e:inventory`, `e2e:coverage`; keep `test:e2e` as an alias of `e2e:mock`. |
| Config | `.env.example` | Document live variables (`E2E_GRAPHQL_ENDPOINT`, `NEXT_PUBLIC_ENABLE_E2E_MOCKS=false`, live app port). |
| Tests | `tests/e2e/mock/**` (move existing specs) | Move today's `auth|inventory|contacts|commerce|accounting|runner.spec.ts` and the mock auth helper unchanged in behavior. |
| Tests | `tests/e2e/live/global-setup.ts` / `global-teardown.ts` (new) | Spawn/stop the TICK-084 backend, health poll, write `.state.json`, validate coverage. |
| Tests | `tests/e2e/live/helpers/graphql.ts` (new) | Typed `signIn`/`me`/`request` helpers and operation-name extraction. |
| Tests | `tests/e2e/live/helpers/fixtures.ts` (new) | Custom `test` fixture: network/error guard + coverage recorder. |
| Tests | `tests/e2e/live/helpers/routes.ts` (new) | Dynamic-route → seeded ID map (from the producer contract). |
| Tests | `tests/e2e/live/auth.setup.ts` (new) | Real `signIn` + `me`, write `storageState` with the correct cookie/localStorage. |
| Tests | `tests/e2e/live/views.smoke.spec.ts` (new) | Table-driven per-route smoke over the view manifest minus allowlist. |
| Tests | `tests/e2e/live/{inventory,contacts,sales,purchases,accounting,pos}.spec.ts` (new) | Real CRUD flows with persistence re-reads. |
| Coverage | `scripts/generate-e2e-inventory.ts` (new) | Generate views/operations manifests from source. |
| Coverage | `scripts/check-e2e-coverage.ts` (new) | Diff executed coverage vs manifests/allowlists; exit non-zero on gaps. |
| Coverage | `tests/e2e/live/coverage/{views,operations}.manifest.json` + `*.allowlist.json` (new) | Generated inventories and justified exclusions. |
| Docs | `README.md` | Document both modes, prerequisites, coverage policy and CI jobs. |
| Client or UI | `src/**` | No product changes. Fix the auth cookie/helper only inside test code. |

### Requirement coverage

| Spec requirement | Plan component |
| --- | --- |
| REQ-U-001, REQ-U-002, REQ-S-002 | ADR-001 + `playwright.mock.config.ts` + `e2e:mock`. |
| REQ-U-003, REQ-S-001 | ADR-002 + `playwright.live.config.ts` env (`NEXT_PUBLIC_ENABLE_E2E_MOCKS=false`). |
| REQ-U-004, REQ-E-002, REQ-E-007 | ADR-003 + `tests/e2e/live/auth.setup.ts` (correct `foundly_access_token`). |
| REQ-U-005, REQ-E-003, REQ-E-007 | ADR-004/006 + `views.smoke.spec.ts` + `views.manifest.json`. |
| REQ-U-006, REQ-E-004 | ADR-004/005 + `operations.manifest.json` + coverage recorder. |
| REQ-U-007, REQ-O-001, REQ-O-003 | ADR-007 + `helpers/routes.ts` using contract fixtures. |
| REQ-U-008, REQ-N-003 | ADR-005 error/GraphQL guard fixture. |
| REQ-U-009 | `README.md` + `.env.example`. |
| REQ-E-001, REQ-N-001, REQ-N-002 | ADR-002 global setup + contract-driven fixture validation. |
| REQ-E-005 | Module CRUD specs with persistence re-read. |
| REQ-E-006, REQ-N-004 | ADR-004/005 + `check-e2e-coverage.ts` in global teardown. |
| REQ-S-003, REQ-N-006, REQ-O-002 | ADR-007 unique markers/cleanup + ephemeral teardown + documented empty states. |
| REQ-S-004, REQ-O-005 | ADR-008 CI jobs + Playwright report/traces. |
| REQ-N-005 | Config guard that fails when MSW/mocked auth is detected in live mode. |
| REQ-O-004 | Playwright tags (`@view`, `@op`) for focused runs without changing coverage semantics. |

## Cross-sidecar integration

This feature **consumes** the contract produced by `forge-backend` in
`sidecars/forge-backend/.brain/features/TICK-084/contract.md`:

- Endpoint discovery: `E2E_GRAPHQL_ENDPOINT` (default `http://127.0.0.1:4010/graphql`).
- CORS origin: live Next dev server origin (default `http://localhost:3000`, configurable).
- Auth handshake: `signIn`/`me` with Bearer `foundly_access_token`.
- Deterministic identities and fixture IDs (tenant, admin, SKU `E2E-SKU-001`, partners, POS terminal).
- Error semantics (`INVALID_CREDENTIALS`, `ACCOUNT_NOT_PROVISIONED`, `FORBIDDEN`, readiness failure).

No new contract is produced by `forge-front`; there is no `contract.md` in this feature because the
ticket is a pure consumer (`target_domain: forge-front`). If the producer contract changes, both sides
must update together.

## Testing strategy

- **Unit**: `generate-e2e-inventory.ts` (route/operation extraction, allowlist diff) and
  `check-e2e-coverage.ts` (missing/excluded logic) with fixtures; operation-name extraction from
  GraphQL bodies.
- **Integration**: live `global-setup` health poll and teardown; auth setup producing a valid
  `storageState`; guard fixture failing on a synthetic GraphQL `errors[]` and on a forced `console.error`.
- **Manual or E2E**: first live run per module; then the full `e2e:live` for the coverage gate;
  `e2e:mock` regression; document the excluded routes/operations list.
- **Quality gates**: `npm run lint`, `npm run build`, `npm run e2e:mock` green on every change;
  `npm run e2e:live` green (or allowlisted) in the dedicated job.

## Risks and mitigation

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Live suite flaky from dev-server compile/hydration timing | False failures | Explicit waits on backend-sourced data, `workers: 1`, retries with trace on CI, warm the Next dev server in global setup. |
| Stale MSW service worker in the browser context | Silent mock traffic in live | Fresh context per test, `NEXT_PUBLIC_ENABLE_E2E_MOCKS=false`, config guard that fails if MSW responds. |
| Route/operation inventory drifts from code | False coverage or gaps | Generated manifests + `e2e:inventory` diff check in CI; coverage gate fails on unlisted items. |
| Destructive mutations pollute later tests | Ordering flakiness | Unique suffixes, explicit cleanup where deletes exist, ephemeral DB per run. |
| Session token expires mid-run (1h) | Late tests redirected to login | Reuse a single storageState created at start; keep the run under the token TTL; re-auth in global setup. |
| Dynamic routes need real IDs | Coverage gaps | `helpers/routes.ts` maps route patterns to contract fixture IDs; allowlist only genuinely unreachable ones. |
| Live job duration/cost | Slow CI | Separate opt-in/nightly job, `workers: 1`, sharding later; `e2e:mock` stays the fast gate. |
| Contract changes silently break assertions | False negatives | Fixtures/IDs imported from a single `tests/e2e/live/fixtures.ts` mirroring the producer contract; contract review on change. |
