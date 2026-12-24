# EARS Specification: Add proactive session refresh timer, tab-resume checks, and cross-tab auth synchronization in forge-front

- **Source Ticket**: `.agents/tickets/backlog/TICK-100-front-proactive-session-refresh-and-cross-tab-sync.md` (GitHub Issue `#88`)
- **Repository**: `forge-front`
- **Domain**: `forge-front`
- **Date**: 2026-12-23
- **Format**: EARS (Easy Approach to Requirements Syntax)
- **Status**: Draft

## Context

In `forge-front`, reactive session refresh on `UNAUTHENTICATED` / HTTP `401` was introduced in `TICK-099` (`src/libs/authSessionCoordinator.ts`, `src/libs/graphqlClient.ts`, `src/services/authService.ts`). However, runtime session lifecycle management in `src/contexts/AuthContext.tsx` still has four verified gaps:

1. **Mount-only check with stale-session bug (`src/contexts/AuthContext.tsx:59-108`):** `initializeAuth` runs once on mount and calls `authService.refreshSession()` when `storedSession.expiresAt < nowEpoch`. When refresh succeeds, line 104 still sets `session: storedSession` in React state instead of the `refreshed` session, leaving `state.session.expiresAt` stale.
2. **No proactive refresh scheduler:** While a user remains authenticated, no timer schedules renewal before `state.session.expiresAt` (Supabase Auth default 3600 s). Sessions inevitably expire and rely on reactive `401` interception or get evicted by `src/middleware.ts` on navigation.
3. **No wake-up or network-recovery re-evaluation:** Background-throttled tabs, laptops waking from sleep, and clients recovering from offline periods never re-check `session.expiresAt` on `visibilitychange` or `online`.
4. **No cross-tab auth synchronization or multi-tab refresh coordination (`src/contexts/AuthContext.tsx:183-195`, `src/services/authService.ts:130-249`):**
   - Signing out in Tab A leaves Tab B with `isAuthenticated: true` in React memory until a GraphQL call fails or navigation occurs.
   - Because Supabase Auth rotates refresh tokens on every `refreshSession` call (`forge-backend/src/modules/auth/services/session.service.ts:144-154`), two tabs waking concurrently near expiry can both call `/api/auth/refresh` and trigger refresh-token reuse revocation for the entire session.

## EARS Requirements

### Ubiquitous

- **REQ-U-001** The system SHALL route all proactive, mount-time, visibility-resume, and network-recovery session renewals through the shared single-flight refresh coordinator defined in `TICK-099` (`src/libs/authSessionCoordinator.ts` / `authService.refreshSessionWithOutcome()`).
- **REQ-U-002** The system SHALL clamp every proactive refresh `setTimeout` delay to the safe range `[0, 2_147_483_647]` ms (32-bit signed integer limit) so custom or long-lived token TTLs never overflow `setTimeout`.
- **REQ-U-003** The system SHALL never include `refreshToken` or raw `accessToken` values in cross-tab broadcast payloads; cross-tab events SHALL carry only typed non-sensitive metadata (such as event type, `expiresAt`, `expiresIn`, and sender identifier).
- **REQ-U-004** The system SHALL prevent cross-tab echo loops so that handling a remote `SESSION_REFRESHED` or `SESSION_SIGNED_OUT` event in a sibling tab does not re-broadcast the same event or issue a redundant `/api/auth/refresh` request.

### Event-driven (When)

- **REQ-E-001** WHEN `AuthProvider` mounts and `storedSession.expiresAt < nowEpoch` triggers a mount-time `authService.refreshSession()` that succeeds, the system SHALL store the `refreshed` `AuthSession` (not the stale `storedSession`) in `AuthContext` state.
- **REQ-E-002** WHEN any session refresh succeeds (proactive timer, mount-time refresh, reactive `TICK-099` GraphQL retry, or tab-resume refresh), the system SHALL update `AuthContext` `state.session`, reschedule the proactive refresh timer using the new `expiresAt`, and broadcast a `SESSION_REFRESHED` event to sibling tabs.
- **REQ-E-003** WHEN the proactive refresh timer fires, the system SHALL re-check the latest stored `expiresAt` and, if renewal is still required (within `REFRESH_LEAD_SECONDS = 60` s of `expiresAt` or past it), invoke the shared single-flight refresh coordinator; if the computed wait exceeded `2_147_483_647` ms and `expiresAt` is still beyond the lead window, the system SHALL reschedule the remaining delay without refreshing prematurely.
- **REQ-E-004** WHEN `document` emits `visibilitychange` with `document.visibilityState === 'visible'` while authenticated, the system SHALL evaluate `session.expiresAt - Date.now() / 1000` and, if `<= 60` s and `navigator.onLine !== false`, trigger the shared single-flight refresh coordinator immediately.
- **REQ-E-005** WHEN `window` emits `online` while authenticated, the system SHALL evaluate `session.expiresAt - Date.now() / 1000` and, if `<= 60` s, trigger the shared single-flight refresh coordinator immediately (cancelling any pending transient-failure backoff timer).
- **REQ-E-006** WHEN a user explicitly calls `signOut()` or when an unrecoverable session expiration (`notifySessionExpired()`) occurs, the system SHALL clear active proactive/retry timers, clear local session state, and broadcast a `SESSION_SIGNED_OUT` event to sibling tabs.
- **REQ-E-007** WHEN a sibling tab receives a `SESSION_REFRESHED` cross-tab event while authenticated, the system SHALL read the updated session from storage (or merge the updated `expiresAt`/`expiresIn`), update `AuthContext` `state.session`, and reschedule its proactive timer without calling `/api/auth/refresh`.
- **REQ-E-008** WHEN a sibling tab receives a `SESSION_SIGNED_OUT` cross-tab event, the system SHALL clear active timers, reset `AuthContext` (`user: null`, `session: null`, `permissions: []`, `activeModules: []`, `isAuthenticated: false`, `isLoading: false`), and redirect cleanly to `/login` (unless already on a public auth route) without calling `/api/auth/refresh`.

### State-driven (While)

- **REQ-S-001** WHILE `state.isAuthenticated` is `true` and `state.session?.expiresAt` is a valid finite epoch timestamp, the system SHALL maintain at most one active proactive refresh timer targeting `expiresAt - 60` seconds (`REFRESH_LEAD_SECONDS = 60`), clearing and rescheduling it whenever `state.session.expiresAt` changes.
- **REQ-S-002** WHILE `state.isAuthenticated` is `true`, the system SHALL keep `document` `visibilitychange`, `window` `online`, and cross-tab auth listeners registered, and SHALL clean up all timers and listeners upon `signOut`, unrecoverable expiration, or `AuthProvider` unmount.

### Unwanted (If / Then)

- **REQ-N-001** IF a proactive, visibility-resume, or online-recovery refresh returns `{ status: 'unauthenticated' }` (`401`), THEN the system SHALL delegate to the `TICK-099` clean session-expired flow (`notifySessionExpired()`), clearing session state, broadcasting `SESSION_SIGNED_OUT`, and redirecting once to a sanitized `/login?redirectTo=...` URL (unless already on a public auth route).
- **REQ-N-002** IF a proactive refresh returns `{ status: 'transient_error' }` (`503` or network failure), THEN the system SHALL preserve the current authenticated session and schedule a bounded retry (e.g., 15–30 s backoff) while `expiresAt` remains in the future or until the `online` event fires.
- **REQ-N-003** IF `navigator.onLine` is `false` when the proactive timer fires or `visibilitychange` triggers, THEN the system SHALL skip the network refresh request and wait for the `online` event (or next scheduled check once online) without logging the user out.
- **REQ-N-004** IF multiple tabs attempt a proactive or wake-up refresh concurrently, THEN the system SHALL serialize the refresh attempt across tabs (via `navigator.locks` when available or a short-lived `localStorage` lease fallback) and re-read stored `expiresAt` immediately before calling `/api/auth/refresh`, skipping the network call if a sibling tab already rotated the session.

### Optional (Where)

- **REQ-O-001** WHERE `BroadcastChannel` is unavailable or unsupported in the browser environment, the system SHALL fall back to `window` `storage` events on `SESSION_STORAGE_KEY` (and/or a dedicated non-sensitive signal key) to propagate `SESSION_REFRESHED` and `SESSION_SIGNED_OUT` across tabs.
- **REQ-O-002** WHERE `navigator.locks` is unavailable in the browser environment, the system SHALL fall back to a short-lived timestamp lease in `localStorage` combined with the pre-refresh `expiresAt` re-check to prevent concurrent cross-tab refresh races.

## Acceptance criteria

- **AC-001** GIVEN an expired `storedSession` in `localStorage` on mount, WHEN `AuthProvider` mounts and `authService.refreshSession()` returns a rotated session with a newer `expiresAt`, THEN `AuthContext` `state.session` holds the refreshed session (new `accessToken` and `expiresAt`) rather than the stale `storedSession`.
- **AC-002** GIVEN an authenticated `AuthProvider` with `session.expiresAt = now + 3600`, WHEN fake timers advance to `3540` s (`expiresAt - 60` s), THEN the system triggers exactly one refresh via the `TICK-099` coordinator, updates `state.session` with the rotated `expiresAt`, and reschedules the next timer for `newExpiresAt - 60` s.
- **AC-003** GIVEN an authenticated `AuthProvider` whose proactive timer fails with `transient_error` (`503` / network error) while `expiresAt` is still in the future, THEN the user remains authenticated and a bounded retry is scheduled (or triggered immediately when `window` emits `online`).
- **AC-004** GIVEN an authenticated `AuthProvider` whose proactive refresh returns `unauthenticated` (`401`), THEN `notifySessionExpired()` clears storage/cookies, resets `AuthContext` state, broadcasts `SESSION_SIGNED_OUT`, and redirects once to `/login?redirectTo=...`.
- **AC-005** GIVEN an authenticated `AuthProvider` with `expiresAt` within 60 s (or past) and `navigator.onLine === true`, WHEN `document` emits `visibilitychange` (`visibilityState = 'visible'`) or `window` emits `online`, THEN a single refresh is triggered via the `TICK-099` coordinator; WHEN `navigator.onLine === false`, THEN no refresh network call is made.
- **AC-006** GIVEN two tabs with `AuthProvider` mounted, WHEN Tab 1 broadcasts `SESSION_REFRESHED` with a newer `expiresAt`, THEN Tab 2 updates its `state.session` and reschedules its proactive timer without issuing `/api/auth/refresh`.
- **AC-007** GIVEN two tabs with `AuthProvider` mounted, WHEN Tab 1 signs out (or experiences unrecoverable expiration) and broadcasts `SESSION_SIGNED_OUT`, THEN Tab 2 clears `AuthContext` state (`isAuthenticated: false`, empty `permissions` and `activeModules`) and redirects cleanly to `/login` without issuing `/api/auth/refresh` (covered by unit tests and Playwright E2E `AUTH-16` with `context.newPage()`).
- **AC-008** GIVEN an authenticated `AuthProvider` with a very large `expiresAt` such that `(expiresAt - 60 - now) * 1000 > 2_147_483_647`, WHEN the proactive timer is scheduled, THEN the timeout delay is clamped to `<= 2_147_483_647` ms and does not fire an immediate premature refresh.

## Out of scope

- Backend changes in `forge-backend` (existing `refreshSession` mutation and `UnauthenticatedException` contract remain unchanged).
- `src/middleware.ts` route-protection and cookie-TTL changes (tracked separately in `TICK-101`).
- Removing `accessToken` from `localStorage` (deferred to a future security hardening ticket).
- Multi-device global sign-out push notifications (WebSockets/SSE across different browsers/devices).

## Assumptions

- `TICK-099` single-flight refresh coordinator (`src/libs/authSessionCoordinator.ts`) and BFF route `/api/auth/refresh` (`TICK-097`) are merged and active on `forge-front` `main`.
- `AuthSession.expiresAt` is always expressed in Unix epoch seconds, matching `forge-backend` and `src/types/authTypes.ts:8`.
- `BroadcastChannel` and `navigator.locks` are available in modern Chromium/Firefox/Safari browsers used by ERP users and Playwright, with `storage` event and lease fallbacks covering restricted/legacy contexts.
- Unit tests continue to run via `tsx --test` (`node:test` + `node:assert/strict`) without introducing a new test runner, and E2E tests run via Playwright (`npm run e2e:mock`).

## Open questions

- None.
