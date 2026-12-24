# Tasks: Add proactive session refresh timer, tab-resume checks, and cross-tab auth synchronization in forge-front

- **Ticket**: `.agents/tickets/backlog/TICK-100-front-proactive-session-refresh-and-cross-tab-sync.md` (GitHub Issue `#88`)
- **Repository**: `forge-front`
- **Plan**: `.brain/features/TICK-100/plan.md`
- **Date**: 2026-12-23

## Conventions

- Each task is atomic and verifiable.
- `[P]` means it can run in parallel with other tasks in the same block.
- Always reference the exact file path to modify.
- Mark `[x]` only when the task is implemented and verified.

## Tasks

- [x] T001 [P] `src/libs/authBroadcast.ts` Implement cross-tab auth channel (`BroadcastChannel('foundly_auth')` with `window` `storage` event fallback, per-tab `senderId` echo filtering, non-sensitive `SESSION_REFRESHED`/`SESSION_SIGNED_OUT` payloads) and `withCrossTabRefreshLock` (`navigator.locks` with `localStorage` lease fallback). Covers `REQ-U-003`, `REQ-U-004`, `REQ-N-004`, `REQ-O-001`, `REQ-O-002`.
- [x] T002 [P] `src/libs/authSessionLifecycle.ts` Implement pure lifecycle helpers (`computeProactiveDelayMs` with int32 clamping, `isWithinRefreshWindow`, `resolveInitialSession` mount-time fix) and `createSessionLifecycleController` (proactive timer at `expiresAt - 60` s, bounded 15–30 s transient backoff, `visibilitychange`/`online`/offline handling, and remote `SESSION_REFRESHED`/`SESSION_SIGNED_OUT` handlers). Covers `REQ-U-001`, `REQ-U-002`, `REQ-U-004`, `REQ-E-001`, `REQ-E-002`, `REQ-E-003`, `REQ-E-004`, `REQ-E-005`, `REQ-E-007`, `REQ-E-008`, `REQ-S-001`, `REQ-S-002`, `REQ-N-001`, `REQ-N-002`, `REQ-N-003`.
- [x] T003 `src/libs/authSessionCoordinator.ts` Add `subscribeSessionRefreshed()` listener registry notified on `{ status: 'refreshed' }` outcomes in `requestSessionRefresh()`, and emit `SESSION_SIGNED_OUT` (`reason: 'session_expired'`) inside `notifySessionExpired()`. Covers `REQ-U-001`, `REQ-E-002`, `REQ-E-006`, `REQ-N-001`.
- [x] T004 `src/services/authService.ts` Wrap `refreshSessionWithOutcome()` in `withCrossTabRefreshLock` with pre-refresh stored `expiresAt` re-check, broadcast `SESSION_REFRESHED` on successful rotation, and broadcast `SESSION_SIGNED_OUT` (`reason: 'sign_out'`) in `signOut()`. Covers `REQ-U-001`, `REQ-U-003`, `REQ-E-002`, `REQ-E-006`, `REQ-N-004`.
- [x] T005 `src/contexts/AuthContext.tsx` Fix `initializeAuth` via `resolveInitialSession` so mount-time refresh updates `state.session`, subscribe to `subscribeSessionRefreshed()`, wire `createSessionLifecycleController` to `state.isAuthenticated` / `state.session?.expiresAt`, `visibilitychange`, `online`, and cross-tab events, and redirect cleanly to `/login` on remote `SESSION_SIGNED_OUT`. Covers `REQ-E-001`, `REQ-E-002`, `REQ-E-004`, `REQ-E-005`, `REQ-E-006`, `REQ-E-007`, `REQ-E-008`, `REQ-S-001`, `REQ-S-002`, `REQ-N-001`, `REQ-N-002`, `REQ-N-003`.
- [x] T006 [P] `src/libs/authBroadcast.test.ts` Add unit tests for `BroadcastChannel`, `storage` fallback, sender-ID echo filtering, token-free payload assertions, and `withCrossTabRefreshLock` (`navigator.locks` + `localStorage` lease fallback). Covers `REQ-U-003`, `REQ-U-004`, `REQ-N-004`, `REQ-O-001`, `REQ-O-002`.
- [x] T007 [P] `src/libs/authSessionLifecycle.test.ts` Add fake-timer unit tests verifying `resolveInitialSession` (`AC-001`), proactive refresh scheduling and rescheduling (`AC-002`), bounded transient backoff (`AC-003`), `unauthenticated` expiration delegation (`AC-004`), `visibilitychange`/`online`/offline checks (`AC-005`), remote `SESSION_REFRESHED` (`AC-006`), remote `SESSION_SIGNED_OUT` (`AC-007`), and int32 `setTimeout` clamping (`AC-008`).
- [x] T008 `src/libs/authSessionCoordinator.test.ts` Add unit tests verifying `subscribeSessionRefreshed()` notifications and `SESSION_SIGNED_OUT` broadcast on `notifySessionExpired()` while preserving `TICK-099` single-flight guarantees. Covers `REQ-E-002`, `REQ-E-006`, `REQ-N-001`.
- [x] T009 `tests/e2e/mock/auth.spec.ts` Add Playwright multi-tab E2E test (`AUTH-16`) using `context.newPage()` verifying Tab 1 logout cleanly redirects Tab 2 to `/login` with zero refresh calls and no error loop. Covers `AC-007`.

## Dependencies

- `T003` depends on `T001`.
- `T004` depends on `T001`, `T003`.
- `T005` depends on `T001`, `T002`, `T003`, `T004`.
- `T006` depends on `T001`.
- `T007` depends on `T001`, `T002`.
- `T008` depends on `T001`, `T003`.
- `T009` depends on `T005`.

## Final verification

- [x] Run unit tests (`sidecars/forge-front/node_modules/.bin/tsx --test sidecars/forge-front/src/libs/*.test.ts`) and confirm all pass.
- [x] Run TypeScript check (`sidecars/forge-front/node_modules/.bin/tsc -p sidecars/forge-front/tsconfig.json --noEmit`) with zero errors.
- [x] Run Playwright E2E auth suite (`npm --prefix /home/solo/Proyectos/forge/erp-forge/forge-front run e2e:mock -- tests/e2e/mock/auth.spec.ts`) including `AUTH-16` multi-tab logout test.
- [x] Verify all spec acceptance criteria (`AC-001`–`AC-008`) and confirm there is no scope drift.
