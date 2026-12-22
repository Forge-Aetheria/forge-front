# Technical Plan: Handle UNAUTHENTICATED and HTTP 401 session refresh with single-flight retry in forge-front GraphQL client

- **Ticket**: .agents/tickets/backlog/TICK-099-front-graphql-unauthenticated-session-refresh.md
- **Repository**: forge-front
- **Domain**: forge-front
- **Spec**: `.brain/features/TICK-099/spec.md`
- **Date**: 2026-12-21

## Summary

Implement reactive session refresh with single-flight request coalescing, bounded one-time replay, and idempotent logout/redirect handling in `forge-front` whenever an authenticated GraphQL request receives `extensions.code === 'UNAUTHENTICATED'` or HTTP `401`.

The strategy introduces a zero-dependency module (`src/libs/authSessionCoordinator.ts`) that decouples `executeGraphQL` (`src/libs/graphqlClient.ts`) from `authService` (`src/services/authService.ts`) and React state (`src/contexts/AuthContext.tsx`). Every requirement in `spec.md` (`REQ-U-001`..`004`, `REQ-E-001`..`004`, `REQ-S-001`..`003`, `REQ-N-001`..`004`, `REQ-O-001`) is mapped cleanly without adding external packages or altering `forge-backend`.

## Technical context

- **Stack**: Next.js `16.5.1` (App Router + BFF Route Handlers), React `19.2.3`, TypeScript `5.9.3`.
- **Dependencies**: Native `fetch`, `AbortController`, Next.js `next/headers` / `next/server`, existing `sanitizeRedirectPath` (`src/utils/redirect.ts`). No new npm dependencies required.
- **Persistence**: Client session metadata in `localStorage` (`foundly_auth_session`, `foundly_auth_user`) and `HttpOnly` auth cookies (`foundly_access_token`, `foundly_refresh_token`) managed via `/api/auth/session` and `/api/auth/refresh`.
- **Testing**:
  - Unit tests: Node built-in test runner (`node:test` + `node:assert/strict`) executed via `npx tsx --test <path>`.
  - E2E tests: Playwright (`^1.65.1`) via `npm run e2e:mock` (`playwright.mock.config.ts`) and `npm run e2e:live` (`playwright.live.config.ts`).
  - Typecheck / lint: `npm run lint` and `npx tsc --noEmit` (or `npm run build`).
- **Constraints**:
  - Supabase Auth enforces refresh-token rotation; concurrent calls to `POST /api/auth/refresh` with the same cookie can trigger full session revocation.
  - `executeGraphQL` is a framework-agnostic module imported by services and cannot import React hooks or `AuthContext` directly.
  - Must remain compatible with E2E mock mode (`NODE_ENV !== 'production' && NEXT_PUBLIC_ENABLE_E2E_MOCKS === 'true'`).

## Architecture decisions

- **ADR-001: Dedicated `authSessionCoordinator.ts` module for single-flight refresh and expiration events** — Introduce a small, pure TypeScript coordinator holding the `inFlightRefresh` promise, the `isHandlingExpiration` guard, and a subscriber set for `session-expired` notifications (`REQ-U-002`, `REQ-S-001`, `REQ-S-003`, `REQ-E-004`).
  - *Rejected alternative*: Importing `authService` directly inside `graphqlClient.ts` and passing a React callback into every service call. Rejected because `authService.ts` already imports `executeGraphQL` from `graphqlClient.ts` (creating a circular dependency), and threading callbacks through every service call is invasive and error-prone.
- **ADR-002: Typed `RefreshOutcome` discriminated union (`refreshed` | `unauthenticated` | `transient_error`)** — Distinguish `401` invalid/revoked refresh responses from `503` / network / timeout failures so transient outages never wipe valid session state or force a logout redirect (`REQ-N-003`).
  - *Rejected alternative*: Returning `AuthSession | null` and treating every `null` as session expiration. Rejected because it conflates backend/network blips (`503`) with revoked sessions (`401`), violating `REQ-N-003`.
- **ADR-003: Hard browser navigation (`window.location.assign`) with `sanitizeRedirectPath` on unrecoverable expiration** — Trigger a single sanitized navigation to `/login?redirectTo=<encodedPathWithSearch>` (skipping if already on a public auth route) after clearing storage/cookies and notifying `AuthContext` (`REQ-E-003`, `REQ-S-002`, `REQ-U-004`, `REQ-N-004`).
  - *Rejected alternative*: Relying solely on Next.js `router.push('/login')` inside `AuthContext`. Rejected because in-flight component state or unmounted hooks can delay or miss navigation, and a centralized idempotent redirect helper guarantees at-most-once navigation even when multiple GraphQL requests fail simultaneously.
- **ADR-004: Explicit `skipAuthRefresh?: boolean` in `RequestOptions` + `token === null` guard** — Skip reactive refresh whenever `options.skipAuthRefresh === true` or `options.token === null`, and pass `skipAuthRefresh: true` on `authService.signOut()` and mock-mode `refreshSession` (`REQ-U-001`, `REQ-U-003`, `REQ-N-002`, `REQ-O-001`).
  - *Rejected alternative*: Regex-parsing the GraphQL query string to guess operation names (`signIn`, `signOut`, `refreshSession`). Rejected as brittle compared to explicit opt-out flags on the already-centralized auth service calls.

## Changes by layer

| Layer | File or module | Change |
| --- | --- | --- |
| Lib / Coordinator | `src/libs/authSessionCoordinator.ts` *(new)* | Implement `RefreshOutcome`, single-flight `requestSessionRefresh()` with `finally` reset, `registerAuthHandlers({ refresh, clearSession })`, `subscribeSessionExpired(listener)`, idempotent `notifySessionExpired()` with public-route check and `sanitizeRedirectPath`, and `resetAuthCoordinatorForTests()`. |
| Lib / GraphQL Client | `src/libs/graphqlClient.ts` | Add `skipAuthRefresh?: boolean` to `RequestOptions`; split single attempt helper; intercept `UNAUTHENTICATED` and `HTTP_401` for authenticated requests; await `requestSessionRefresh()`; replay once with rotated `accessToken`; handle second failure, `unauthenticated`, and `transient_error` outcomes (`REQ-U-001`, `REQ-E-001`..`003`, `REQ-N-001`..`003`). |
| Domain / Service | `src/services/authService.ts` | Implement `refreshSessionWithOutcome()` returning `RefreshOutcome` (distinguishing `401` vs `503`/network; using `{ token: null, skipAuthRefresh: true }` in E2E mock mode); delegate `authService.refreshSession()` through the shared coordinator; register handlers with `authSessionCoordinator`; pass `{ skipAuthRefresh: true }` in `signOut()` (`REQ-U-003`, `REQ-S-001`, `REQ-N-003`, `REQ-O-001`). |
| Client / Context | `src/contexts/AuthContext.tsx` | Subscribe to `subscribeSessionExpired` in `AuthProvider` to reset `user`, `session`, `permissions`, `activeModules`, and `isAuthenticated: false` cleanly when the coordinator fires session expiration (`REQ-U-002`, `REQ-E-003`). |
| Tests / Unit | `src/libs/authSessionCoordinator.test.ts` *(new)* | Verify single-flight coalescing, `finally` reset, idempotent expiration, public-route suppression, and `sanitizeRedirectPath` edge cases (`AC-001`, `AC-003`, `AC-004`). |
| Tests / Unit | `src/libs/graphqlClient.test.ts` *(new)* | Verify `UNAUTHENTICATED` and HTTP `401` refresh + single retry, 5-way concurrent coalescing, failed `401` refresh logout, double `UNAUTHENTICATED` stop, `token: null` / `skipAuthRefresh: true` bypass, and `503`/network session preservation (`AC-001`..`AC-006`). |
| Tests / E2E | `tests/e2e/mock/auth.spec.ts` & `src/mocks/handlers/authHandlers.ts` | Add Playwright mock scenarios for mid-session expired access token transparent recovery and revoked refresh token clean logout + `/login?redirectTo=...` redirect (`AC-007`). |

## Cross-sidecar integration

No cross-sidecar contract changes (`contract: false`). `forge-front` consumes existing, already-deployed `forge-backend` contracts:
- `UnauthenticatedException` (`sidecars/forge-backend/src/shared/auth/auth.errors.ts:49-53`) → `extensions.code = "UNAUTHENTICATED"`.
- `refreshSession(input: RefrescarSesionInput!): AuthSession!` (`sidecars/forge-backend/src/modules/auth/resolvers/auth.resolver.ts:76-84`, `src/modules/auth/services/session.service.ts:144-154`).

## Testing strategy

- **Unit (`npx tsx --test src/libs/authSessionCoordinator.test.ts src/libs/graphqlClient.test.ts`)**:
  - Mock `globalThis.fetch` and minimal `window`/`localStorage` shims.
  - Cover all acceptance criteria `AC-001` through `AC-006` deterministically with zero network calls.
- **Integration / Mock E2E (`npm run e2e:mock -- tests/e2e/mock/auth.spec.ts`)**:
  - Simulate an expired access token mid-session returning `UNAUTHENTICATED` on first request and succeeding after `refreshSession`.
  - Simulate an expired access token paired with a rejected `refreshSession` (`401`) and assert clean logout + redirect to `/login?redirectTo=...`.
- **Static verification**:
  - `npx tsc --noEmit` and `npm run lint` in `sidecars/forge-front`.

## Risks and mitigation

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Circular import between `graphqlClient.ts` and `authService.ts` | Runtime `undefined` reference or Next.js bundler warning | Register `authService` handlers into `authSessionCoordinator.ts` lazily or at module init; `graphqlClient.ts` only imports `authSessionCoordinator.ts` (`ADR-001`). |
| Infinite refresh loop if `/api/auth/refresh` or `REFRESH_SESSION_MUTATION` fails with `401`/`UNAUTHENTICATED` | Browser hang / request storm | Bound retries to max 1 per `executeGraphQL` call (`REQ-N-001`) and pass `{ token: null, skipAuthRefresh: true }` in mock refresh and `signOut` (`REQ-U-003`, `REQ-N-002`, `REQ-O-001`). |
| `authService.refreshSession()` called before `authService` registers handlers (e.g., SSR or isolated import) | Refresh skipped unexpectedly | Ensure `authService.ts` registers handlers on import and `graphqlClient.ts` handles an unregistered coordinator safely by propagating the original error. |
| Redundant `POST /api/auth/session` after `POST /api/auth/refresh` | Extra BFF round-trip on refresh | Keep `saveSession` behavior compatible or add an internal flag `skipCookieSync` when `POST /api/auth/refresh` already updated cookies; verify cookies remain consistent in both mock and live modes. |
| Redirect loop when user is already on `/login` or `/reset-password` | Broken public auth views | Check `PUBLIC_AUTH_PATHS` in `notifySessionExpired()` before calling `window.location.assign` (`REQ-S-002`). |
