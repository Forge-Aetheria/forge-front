# Tasks: Handle UNAUTHENTICATED and HTTP 401 session refresh with single-flight retry in forge-front GraphQL client

- **Ticket**: .agents/tickets/backlog/TICK-099-front-graphql-unauthenticated-session-refresh.md
- **Repository**: forge-front
- **Plan**: `.brain/features/TICK-099/plan.md`
- **Date**: 2026-12-21

## Conventions

- Each task is atomic and verifiable.
- `[P]` means it can run in parallel with other tasks in the same block.
- Always reference the exact file path to modify.
- Mark `[x]` only when the task is implemented and verified.

## Tasks

- [x] T001 `src/libs/authSessionCoordinator.ts` Create the zero-dependency auth session coordinator exporting `RefreshOutcome`, single-flight `requestSessionRefresh()` (clearing `inFlightRefresh` in `finally`), `registerAuthHandlers()`, `subscribeSessionExpired()`, idempotent `notifySessionExpired()` with public-auth-route guard and `sanitizeRedirectPath` redirect builder, and `resetAuthCoordinatorForTests()` (`REQ-U-002`, `REQ-U-004`, `REQ-E-003`, `REQ-E-004`, `REQ-S-001`, `REQ-S-002`, `REQ-S-003`, `REQ-N-004`).
- [x] T002 `src/libs/graphqlClient.ts` Add `skipAuthRefresh?: boolean` to `RequestOptions`, extract single-attempt execution helper, intercept `extensions.code === 'UNAUTHENTICATED'` and HTTP `401` (`HTTP_401`) on refresh-eligible requests, await `requestSessionRefresh()`, replay the original request at most once with the rotated `accessToken`, trigger `notifySessionExpired()` on unrecoverable `401` or second `UNAUTHENTICATED` failure, and preserve session state on transient `503`/network refresh failures (`REQ-U-001`, `REQ-E-001`, `REQ-E-002`, `REQ-E-003`, `REQ-N-001`, `REQ-N-002`, `REQ-N-003`).
- [x] T003 `src/services/authService.ts` Implement `refreshSessionWithOutcome()` distinguishing `refreshed`, `unauthenticated` (`401`), and `transient_error` (`503`/network/timeout), pass `{ token: null, skipAuthRefresh: true }` in E2E mock refresh mode, route `authService.refreshSession()` through the shared coordinator, register refresh/clear handlers with `authSessionCoordinator`, and pass `{ skipAuthRefresh: true }` in `authService.signOut()` (`REQ-U-003`, `REQ-S-001`, `REQ-N-003`, `REQ-O-001`).
- [x] T004 [P] `src/contexts/AuthContext.tsx` Subscribe to `subscribeSessionExpired()` inside `AuthProvider` to reset `state` (`user: null`, `session: null`, `isLoading: false`, `isAuthenticated: false`), `permissions: []`, and `activeModules: []` cleanly on unrecoverable session expiration (`REQ-U-002`, `REQ-E-003`).
- [x] T005 [P] `src/libs/authSessionCoordinator.test.ts` Add `node:test` unit tests covering single-flight coalescing across concurrent callers, `finally` reset for subsequent expirations, idempotent expiration suppression, public-route redirect suppression, and `sanitizeRedirectPath` fallback (`REQ-U-004`, `REQ-E-004`, `REQ-S-001`, `REQ-S-002`, `REQ-S-003`, `REQ-N-004`, `AC-001`, `AC-003`).
- [x] T006 `src/libs/graphqlClient.test.ts` Add `node:test` unit tests covering 5-way concurrent `UNAUTHENTICATED` coalescing + 1 refresh + 5 replays (`AC-001`), HTTP `401` refresh + replay (`AC-002`), failed `401` refresh clean logout + sanitized redirect (`AC-003`), second `UNAUTHENTICATED` after retry stopping without a second refresh (`AC-004`), `{ token: null }` / `{ skipAuthRefresh: true }` bypass (`AC-005`), and `503` / network refresh preserving session state (`AC-006`).
- [x] T007 `tests/e2e/mock/auth.spec.ts` Add Playwright mock E2E tests (and update `src/mocks/handlers/authHandlers.ts` if needed) verifying mid-session expired access token transparent rotation without losing screen state, and revoked refresh token clean logout + redirect to `/login?redirectTo=...` (`AC-007`).

## Dependencies

- T002 depends on T001.
- T003 depends on T001 and T002.
- T004 depends on T001.
- T005 depends on T001.
- T006 depends on T001, T002, and T003.
- T007 depends on T002, T003, and T004.

## Final verification

- [ ] Run unit tests: `npx tsx --test src/libs/authSessionCoordinator.test.ts src/libs/graphqlClient.test.ts` in `sidecars/forge-front`.
- [ ] Run static checks: `npx tsc --noEmit` and `npm run lint` in `sidecars/forge-front`.
- [ ] Run Playwright mock auth suite: `npm run e2e:mock -- tests/e2e/mock/auth.spec.ts` in `sidecars/forge-front`.
- [ ] Verify all spec acceptance criteria (`AC-001` through `AC-007`) and confirm zero scope drift (`/analyze`).
