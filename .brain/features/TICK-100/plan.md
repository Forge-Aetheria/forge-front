# Technical Plan: Add proactive session refresh timer, tab-resume checks, and cross-tab auth synchronization in forge-front

- **Ticket**: `.agents/tickets/backlog/TICK-100-front-proactive-session-refresh-and-cross-tab-sync.md` (GitHub Issue `#88`)
- **Repository**: `forge-front`
- **Domain**: `forge-front`
- **Spec**: `.brain/features/TICK-100/spec.md`
- **Date**: 2026-12-23

## Summary

To eliminate avoidable JWT expirations, stale mount-time state, and multi-tab refresh-token reuse revocations in `forge-front`, we will extend the `TICK-099` single-flight refresh coordinator with:

1. A dedicated cross-tab synchronization and locking helper (`src/libs/authBroadcast.ts`) using `BroadcastChannel('foundly_auth')` with `window` `storage` event fallback, plus `navigator.locks` with a `localStorage` lease fallback to serialize multi-tab refreshes (`REQ-U-003`, `REQ-U-004`, `REQ-N-004`, `REQ-O-001`, `REQ-O-002`).
2. A pure, timer-testable session lifecycle controller (`src/libs/authSessionLifecycle.ts`) that implements proactive scheduling (`expiresAt - 60` s with int32 clamping), bounded transient-failure backoff, `visibilitychange` and `online` checks, mount-time session resolution (`initializeAuth` fix), and remote cross-tab event handling (`REQ-U-001`, `REQ-U-002`, `REQ-E-001`–`REQ-E-008`, `REQ-S-001`, `REQ-S-002`, `REQ-N-001`–`REQ-N-003`).
3. Minimal wiring in `src/libs/authSessionCoordinator.ts`, `src/services/authService.ts`, and `src/contexts/AuthContext.tsx` so proactive, reactive (`TICK-099`), and cross-tab events stay synchronized without duplicating `/api/auth/refresh` calls.

## Technical context

- **Stack**: Next.js `16.5.1` (App Router), React `19.2.3`, TypeScript `5.9.3`.
- **Dependencies**: No new runtime or dev dependencies required. Uses standard Web APIs (`setTimeout`, `document.visibilityState`, `window` `online`/`storage`, `BroadcastChannel`, `navigator.locks`) with graceful feature-detected fallbacks.
- **Persistence**: Client-side `localStorage` (`foundly_auth_session`, `foundly_auth_user`, plus short-lived non-sensitive coordination keys `foundly_auth_sync_event` and `foundly_auth_refresh_lock` when fallbacks are used) and BFF HttpOnly cookies managed by `/api/auth/session` and `/api/auth/refresh` (`TICK-097`).
- **Testing**:
  - Unit tests via `sidecars/forge-front/node_modules/.bin/tsx --test` (`node:test`, `node:assert/strict`, `mock.timers`).
  - Static typecheck via `sidecars/forge-front/node_modules/.bin/tsc -p sidecars/forge-front/tsconfig.json --noEmit`.
  - E2E tests via Playwright (`npm --prefix /home/solo/Proyectos/forge/erp-forge/forge-front run e2e:mock -- tests/e2e/mock/auth.spec.ts`).
- **Constraints**:
  - `setTimeout` delays must stay within `[0, 2_147_483_647]` ms.
  - Cross-tab payloads must never carry `refreshToken` or `accessToken`.
  - No React Testing Library / JSDOM in `forge-front` `devDependencies`; keeping scheduling and lifecycle logic in pure TypeScript modules allows deterministic unit testing with `node:test` + fake timers.
  - Never run `npm install` through the `sidecars/forge-front` symlink (only real path if ever needed; no package changes expected here).

## Architecture decisions

- **ADR-001: Extract proactive lifecycle & cross-tab logic into `src/libs/authSessionLifecycle.ts` and `src/libs/authBroadcast.ts` rather than inlining inside `AuthContext.tsx`**
  - *Rationale*: Keeps `AuthContext.tsx` concise and enables full deterministic unit testing with `node:test` and fake timers (`mock.timers`) without adding JSDOM/RTL dependencies.
  - *Rejected alternative*: Inlining timers, `BroadcastChannel`, and `navigator.locks` inside React `useEffect` hooks in `AuthContext.tsx` (harder to unit-test with existing `tsx --test` setup and prone to stale closure bugs).
- **ADR-002: Metadata-only cross-tab events (`expiresAt`, `expiresIn`, `senderId`, `timestamp`) instead of broadcasting full `AuthSession`**
  - *Rationale*: Enforces `REQ-U-003` so tokens are never transmitted over `BroadcastChannel` or written to auxiliary `localStorage` keys, remaining aligned with `TICK-097` and future `localStorage` `accessToken` removal. Sibling tabs read updated session state from `authService.getStoredSession()` or update `expiresAt`/`expiresIn` in memory.
  - *Rejected alternative*: Broadcasting the full `AuthSession` object including `accessToken`.
- **ADR-003: Cross-tab lock (`navigator.locks` + `localStorage` lease fallback) inside `authService.refreshSessionWithOutcome()` with pre-refresh `expiresAt` re-check**
  - *Rationale*: Both proactive timers (`TICK-100`) and reactive GraphQL `UNAUTHENTICATED` retries (`TICK-099`) flow through `requestSessionRefresh()` → `authService.refreshSessionWithOutcome()`. Placing the cross-tab lock and `expiresAt` re-check there protects all refresh paths against concurrent Supabase refresh-token rotation races (`REQ-N-004`).
  - *Rejected alternative*: Guarding only the proactive timer in `AuthContext.tsx`, which would still leave reactive + proactive races across tabs unprotected.
- **ADR-004: Add `subscribeSessionRefreshed` to `src/libs/authSessionCoordinator.ts`**
  - *Rationale*: Ensures reactive `TICK-099` refreshes triggered by `graphqlClient.ts` automatically update `AuthContext` `state.session` and reschedule the proactive timer (`REQ-E-002`).
  - *Rejected alternative*: Polling `localStorage` in `AuthContext.tsx` to detect reactive refreshes.

## Changes by layer

| Layer | File or module | Change |
| --- | --- | --- |
| Domain / lib (new) | `src/libs/authBroadcast.ts` | Implement typed cross-tab event channel (`BroadcastChannel('foundly_auth')` + `storage` fallback), sender-ID echo filtering, and `withCrossTabRefreshLock` (`navigator.locks` + `localStorage` lease fallback). |
| Domain / lib (new) | `src/libs/authSessionLifecycle.ts` | Implement `computeProactiveDelayMs` (int32 clamped), `isWithinRefreshWindow`, `resolveInitialSession` (mount-time bug fix), and `createSessionLifecycleController` (timer, bounded transient backoff, `visibilitychange`, `online`, remote `SESSION_REFRESHED` / `SESSION_SIGNED_OUT` handling). |
| Domain / coordinator | `src/libs/authSessionCoordinator.ts` | Add `subscribeSessionRefreshed()` listener set, notify on `{ status: 'refreshed' }` outcomes, and broadcast `SESSION_SIGNED_OUT` (`reason: 'session_expired'`) inside `notifySessionExpired()`. |
| Service | `src/services/authService.ts` | Wrap `refreshSessionWithOutcome()` in `withCrossTabRefreshLock` with pre-refresh `expiresAt` re-check; broadcast `SESSION_REFRESHED` on rotation success and `SESSION_SIGNED_OUT` on `signOut()`. |
| Client / UI context | `src/contexts/AuthContext.tsx` | Fix `initializeAuth` to store `refreshed` session instead of stale `storedSession`; subscribe to `subscribeSessionRefreshed`; wire `createSessionLifecycleController` to `state.isAuthenticated` / `state.session?.expiresAt`, `visibilitychange`, `online`, and cross-tab events; handle remote `SESSION_SIGNED_OUT` with clean redirect to `/login`. |
| Unit tests (new/mod) | `src/libs/authBroadcast.test.ts`, `src/libs/authSessionLifecycle.test.ts`, `src/libs/authSessionCoordinator.test.ts` | Verify fake-timer scheduling, int32 clamping, `initializeAuth` fix, `visibilitychange`/`online`/offline behavior, transient backoff, cross-tab sync (no echo, no redundant refresh), and multi-tab lock re-check. |
| E2E tests | `tests/e2e/mock/auth.spec.ts` | Add Playwright multi-tab test (`AUTH-16`) using `context.newPage()` verifying Tab 1 logout cleanly transitions Tab 2 to `/login` with zero `/api/auth/refresh` requests and no error loop. |

## Cross-sidecar integration

None. All changes are self-contained inside `forge-front` and consume the existing `forge-backend` `refreshSession` mutation and `forge-front` `/api/auth/refresh` BFF endpoint without contract modifications (no `contract.md` required).

## Testing strategy

- **Unit (`tsx --test`)**:
  - `src/libs/authBroadcast.test.ts`: `BroadcastChannel` publish/receive, `storage` event fallback when `BroadcastChannel` is absent, self-sender filtering, payload assertion (no `accessToken`/`refreshToken`), and `withCrossTabRefreshLock` serialization under both `navigator.locks` and `localStorage` lease fallback.
  - `src/libs/authSessionLifecycle.test.ts`:
    - `resolveInitialSession` returns rotated session (not stale `storedSession`) when mount-time refresh succeeds (`AC-001`).
    - Fake-timer scheduling fires exactly at `expiresAt - 60` s, updates state, and reschedules to `newExpiresAt - 60` s (`AC-002`).
    - Transient `503`/network failure preserves session and retries with bounded 15–30 s backoff; `online` cancels backoff and refreshes immediately (`AC-003`).
    - `unauthenticated` (`401`) delegates to `notifySessionExpired()` (`AC-004`).
    - `visibilitychange` (`visible`) and `online` trigger a single refresh when `<= 60` s remain and skip when `navigator.onLine === false` (`AC-005`).
    - Remote `SESSION_REFRESHED` updates session and reschedules timer with `0` refresh calls (`AC-006`).
    - Remote `SESSION_SIGNED_OUT` clears state and triggers `/login` redirect with `0` refresh calls and no re-broadcast (`AC-007`).
    - Clamping when `(expiresAt - 60 - now) * 1000 > 2_147_483_647` reschedules without premature refresh (`AC-008`).
  - `src/libs/authSessionCoordinator.test.ts` and `src/libs/graphqlClient.test.ts`: verify `subscribeSessionRefreshed` and `TICK-099` non-regression.
- **Typecheck**: `sidecars/forge-front/node_modules/.bin/tsc -p sidecars/forge-front/tsconfig.json --noEmit`.
- **E2E (Playwright mock)**:
  - `npm --prefix /home/solo/Proyectos/forge/erp-forge/forge-front run e2e:mock -- tests/e2e/mock/auth.spec.ts`
  - New `AUTH-16` test opens two tabs (`page` and `secondPage = await context.newPage()`) on authenticated routes, triggers sign-out in Tab 1, and asserts Tab 2 navigates to `/login`, clears `foundly_auth_session`, and issues `0` `RefreshSession` / `/api/auth/refresh` requests.

## Risks and mitigation

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Background tab timer throttling delays `setTimeout` past `expiresAt` | Proactive refresh fires late | `visibilitychange` (`visible`) immediately re-checks `expiresAt` on tab focus, and `TICK-099` reactive interceptor transparently recovers any in-flight `UNAUTHENTICATED` GraphQL call. |
| Two tabs wake simultaneously and attempt refresh at the exact same millisecond | Supabase refresh-token reuse detection revokes the entire session | `withCrossTabRefreshLock` (`navigator.locks` + `localStorage` lease fallback) serializes refresh attempts, and re-reading `storedSession.expiresAt` inside the lock skips redundant network calls when a sibling tab already rotated. |
| Cross-tab event echo causes infinite `SESSION_SIGNED_OUT` or `SESSION_REFRESHED` loops | CPU spike, repeated redirects, or duplicate refreshes | Every broadcast carries a per-tab `senderId` + `timestamp`; listeners ignore self-originated events and remote handlers never re-broadcast. |
| `setTimeout` overflow on unusually long token TTLs (> 24.8 days) | Timer fires immediately in a tight loop | Clamp delay to `MAX_TIMEOUT_MS = 2_147_483_647` and re-check `isWithinRefreshWindow` when the timer fires before invoking refresh. |
| SSR / Node test environment lacks `window`, `document`, `BroadcastChannel`, or `navigator.locks` | Runtime `ReferenceError` during Next.js SSR or unit tests | Guard all browser globals (`typeof window !== 'undefined'`, feature checks) and support dependency injection in `authSessionLifecycle.ts`. |
