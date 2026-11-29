# Tasks: FE-TEST: separar la suite E2E mock de la integración real y cubrir vistas, fetch y mutations contra backend

- **Ticket**: .agents/tickets/backlog/TICK-085-forge-front-fe-test-e2e-live-vistas-fetch-mutations.md
- **Repository**: forge-front
- **Plan**: `.brain/features/TICK-085/plan.md`
- **Spec**: `.brain/features/TICK-085/spec.md`
- **Producer Contract**: `sidecars/forge-backend/.brain/features/TICK-084/contract.md`
- **Date**: 2026-11-29

## Conventions

- Each task is atomic and verifiable.
- `[P]` means it can run in parallel with other tasks in the same block.
- Always reference the exact file path to modify.
- Mark `[x]` only when the task is implemented and verified.

## Tasks

- [x] T001 [P] `tests/e2e/mock/` Reorganize the existing suite: move the six legacy `*.spec.ts` files into `tests/e2e/mock/` and the mock login helper into `tests/e2e/mock/helpers/auth.ts`, updating relative imports without changing behavior. (REQ-U-001, REQ-U-002, REQ-S-002)
- [x] T002 `playwright.config.ts` Reduce it to a shared base and add `playwright.mock.config.ts` (new) with `testDir: tests/e2e/mock` and the MSW `webServer` (`NEXT_PUBLIC_ENABLE_E2E_MOCKS=true`). (REQ-U-001, REQ-U-002, REQ-S-002) Depends on T001.
- [x] T003 [P] `scripts/generate-e2e-inventory.ts` Create the inventory generator: derive routes from `src/app/**/page.tsx` (67) and operations from `src/graphql/*.gql.ts` (159), emit the manifests, and support a `--check` mode that fails on drift. (REQ-U-005, REQ-U-006)
- [x] T004 [P] `tests/e2e/live/coverage/views.manifest.json` and `tests/e2e/live/coverage/views.allowlist.json` Generate the view manifest and curate the justified exclusions (platform-admin, onboarding, email verify/reset, not-found). (REQ-U-005, REQ-N-004) Depends on T003.
- [x] T005 [P] `tests/e2e/live/coverage/operations.manifest.json` and `tests/e2e/live/coverage/operations.allowlist.json` Generate the operation manifest and curate justified exclusions (external side effects, platform elevation, destructive deletes, email flows). (REQ-U-006, REQ-N-004) Depends on T003.
- [x] T006 [P] `tests/e2e/live/helpers/graphql.ts` and `tests/e2e/live/helpers/fixtures.ts` Create the live test fixture: extract GraphQL operation names from requests, record executed operations to a run-scoped JSON file, and fail on GraphQL `errors[]`, `HTTP 5xx`, `console.error` and `pageerror`; include the live-mode config guard that rejects MSW traffic. (REQ-U-008, REQ-E-004, REQ-N-003, REQ-N-005)
- [x] T007 `scripts/check-e2e-coverage.ts` Create the coverage gate: diff executed views/operations against manifests and allowlists, fail on gaps, and emit the coverage report. (REQ-U-006, REQ-E-006, REQ-N-004) Depends on T004, T005, T006.
- [x] T008 `tests/e2e/live/global-setup.ts` and `tests/e2e/live/global-teardown.ts` Spawn the TICK-084 backend (`npm run e2e:live` in `../forge-backend`), poll GraphQL `health` until `OK/OK`, write `tests/e2e/live/.state.json`, stop it on teardown, and invoke the coverage gate. (REQ-E-001, REQ-E-006, REQ-N-001, REQ-N-002) Depends on T006, T007.
- [x] T009 `tests/e2e/live/auth.setup.ts` and `tests/e2e/live/helpers/routes.ts` Implement the real `signIn` + `me` setup project that writes `storageState` with the `foundly_access_token` cookie and correct localStorage, plus the dynamic-route → seeded fixture ID map from the producer contract. (REQ-U-004, REQ-E-002, REQ-E-007, REQ-O-001, REQ-O-003) Depends on T006.
- [x] T010 `playwright.live.config.ts` Create the live config: `testDir: tests/e2e/live`, live Next `baseURL`, `webServer` with `NEXT_PUBLIC_ENABLE_E2E_MOCKS=false` and `NEXT_PUBLIC_GRAPHQL_ENDPOINT`, setup project + `storageState`, `globalSetup`/`globalTeardown`, and `@view`/`@op` tags. (REQ-U-003, REQ-S-001, REQ-S-004, REQ-O-004) Depends on T002, T008, T009.
- [x] T011 `package.json`, `.env.example` and `README.md` Add `e2e:mock`, `e2e:live`, `e2e:inventory`, `e2e:coverage` scripts (keep `test:e2e` as the mock alias), document live env variables and prerequisites, and describe the coverage/exclusion policy and separate CI jobs. (REQ-U-009, REQ-S-004, REQ-O-005) Depends on T010.
- [x] T012 `tests/e2e/live/views.smoke.spec.ts` Implement the table-driven per-route smoke over the view manifest minus allowlist: assert root render, no `/login` redirect and no guard errors, with documented empty-state assertions. (REQ-U-005, REQ-E-003, REQ-E-007, REQ-O-002) Depends on T004, T009, T010.
- [x] T013 `tests/e2e/live/inventory.spec.ts` and `tests/e2e/live/contacts.spec.ts` Implement real CRUD flows for inventory and contacts with unique markers and persistence re-reads. (REQ-E-005, REQ-U-007, REQ-S-003, REQ-N-006) Depends on T012.
- [x] T014 `tests/e2e/live/sales.spec.ts` and `tests/e2e/live/purchases.spec.ts` Implement real sales/purchase quote flows with persistence re-reads and deterministic fixtures. (REQ-E-005, REQ-U-007, REQ-S-003, REQ-N-006) Depends on T012.
- [x] T015 `tests/e2e/live/accounting.spec.ts` and `tests/e2e/live/pos.spec.ts` Implement accounting entry/adjustment and POS flows with persistence re-reads and deterministic fixtures. (REQ-E-005, REQ-U-007, REQ-S-003, REQ-N-006) Depends on T012.
- [x] T016 Final verification: run `npm run lint`, `npm run build`, `npm run e2e:mock`, `npm run e2e:inventory -- --check`, and `npm run e2e:live` + `npm run e2e:coverage`; confirm coverage report, teardown and the config guard; verify acceptance criteria AC-001..AC-008 and no scope drift. (All REQ-*) Depends on all tasks.

## Dependencies

- T002 depends on T001.
- T004 depends on T003.
- T005 depends on T003.
- T007 depends on T004, T005, T006.
- T008 depends on T006, T007.
- T009 depends on T006.
- T010 depends on T002, T008, T009.
- T011 depends on T010.
- T012 depends on T004, T009, T010.
- T013, T014, T015 depend on T012.
- T016 depends on T001–T015.
- Parallel block: T003, T006 may run concurrently (no shared files) after T001/T002.

## Final verification

- [x] Run `npm run lint` and `npm run build`. — build OK; `tsc --noEmit` OK; `eslint tests/e2e scripts` clean. Global `npm run lint` still reports 71 pre-existing `src/` errors (unrelated).
- [x] Run `npm run e2e:mock` and keep the legacy mock suite green. — 11/11 passed.
- [x] Run `npm run e2e:inventory -- --check` and confirm manifests match the code (67 views / 159 operations baseline). — up to date: 67 views / 159 operations.
- [x] Run `npm run e2e:live` and `npm run e2e:coverage`; confirm the coverage report lists covered/excluded items and the gate fails on gaps. — 55/55 passed; coverage PASSED: 48 views/46 operations covered, 0 uncovered; `coverage/report.json` generated.
- [x] Confirm the live config guard rejects MSW and that teardown removes the backend containers. — `assertNoMsw` runs in the auto fixture on every live test (detection condition validated against the mock worker); teardown stops the backend and removes `forge-test-*` containers.
- [x] Verify spec acceptance criteria AC-001..AC-008. — AC-001..006/008 verified by mock+live runs; AC-007 via the separate `e2e-mock.yml`/`e2e-live.yml` workflows and docs.
- [x] Confirm there is no scope drift into TICK-084 (backend) or foundly-pos. — Only one documented correction to TICK-084 fixtures (tenant `plan: PRO`), reflected in its contract/spec; no foundly-pos changes.
