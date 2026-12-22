# EARS Specification: Handle UNAUTHENTICATED and HTTP 401 session refresh with single-flight retry in forge-front GraphQL client

- **Source Ticket**: .agents/tickets/backlog/TICK-099-front-graphql-unauthenticated-session-refresh.md
- **Ticket**: .agents/tickets/backlog/TICK-099-front-graphql-unauthenticated-session-refresh.md
- **Repository**: forge-front
- **Domain**: forge-front
- **Date**: 2026-12-21
- **Format**: EARS (Easy Approach to Requirements Syntax)
- **Status**: Draft

## Context

In `forge-front`, runtime GraphQL requests executed via `executeGraphQL` (`src/libs/graphqlClient.ts:44-119`) do not handle expired access tokens during an active session:

- **Provider contract (`forge-backend`):** Protected GraphQL operations reject expired or invalid Bearer JWTs with `UnauthenticatedException` (`src/shared/auth/auth.errors.ts:49-53`), exposing `extensions.code = "UNAUTHENTICATED"` (HTTP 401 semantics). Session rotation is exposed via the public mutation `refreshSession(input: RefrescarSesionInput!): AuthSession!` (`src/modules/auth/resolvers/auth.resolver.ts:76-84`, `src/modules/auth/services/session.service.ts:144-154`). Supabase Auth rotates refresh tokens on every refresh and revokes the session if a previously rotated refresh token is reused concurrently.
- **Client BFF (`forge-front`):** `POST /api/auth/refresh` (`src/app/api/auth/refresh/route.ts:27-101`) reads the `HttpOnly` cookie `foundly_refresh_token`, rotates tokens via `forge-backend`, updates both `foundly_access_token` and `foundly_refresh_token` cookies, and returns `{ accessToken, expiresIn, expiresAt, tokenType }` (`200`), `401` on invalid/missing refresh token, or `503` when upstream is unavailable. `authService.refreshSession()` (`src/services/authService.ts:122-192`) wraps this endpoint (with an E2E mock fallback).
- **Detected gap:** `AuthContext` (`src/contexts/AuthContext.tsx:82-98`) only attempts `authService.refreshSession()` once on mount during `initializeAuth`. `executeGraphQL` (`src/libs/graphqlClient.ts:44-119`) throws `GraphQLClientError` immediately on `UNAUTHENTICATED` or HTTP `401` without refreshing, coalescing concurrent refreshes, retrying the operation, or triggering a clean logout/redirect. Additionally, `authService.signOut()` (`src/services/authService.ts:194-207`) invokes `executeGraphQL(SIGN_OUT_MUTATION)` without opting out of auth refresh.

## EARS Requirements

### Ubiquitous

- **REQ-U-001** The system SHALL expose an optional `skipAuthRefresh?: boolean` flag in `RequestOptions` (`src/libs/graphqlClient.ts`) so callers can explicitly opt out of reactive session refresh.
- **REQ-U-002** The system SHALL decouple `executeGraphQL` (`src/libs/graphqlClient.ts`) from React state in `AuthContext` (`src/contexts/AuthContext.tsx`) via a lightweight callback or event subscription mechanism to prevent circular module dependencies.
- **REQ-U-003** The system SHALL pass `skipAuthRefresh: true` when `authService.signOut()` (`src/services/authService.ts:194-207`) executes `SIGN_OUT_MUTATION`, ensuring logout never triggers a session refresh.
- **REQ-U-004** The system SHALL sanitize all `redirectTo` targets constructed during session-expired redirects using `sanitizeRedirectPath` (`src/utils/redirect.ts`).

### Event-driven (When)

- **REQ-E-001** WHEN an authenticated `executeGraphQL` request receives either HTTP status `401` or a GraphQL response error with `extensions.code === 'UNAUTHENTICATED'`, the system SHALL invoke the shared single-flight refresh coordinator before propagating the error.
- **REQ-E-002** WHEN the single-flight refresh coordinator resolves with a new `AuthSession` containing a valid `accessToken`, the system SHALL replay the original GraphQL request **at most once** using `Authorization: Bearer <newAccessToken>` and return its result to the caller.
- **REQ-E-003** WHEN the single-flight refresh coordinator rejects or returns `null` due to an invalid/revoked session (`401`), the system SHALL invoke the idempotent session-expired handler once, clear client session storage and `HttpOnly` cookies (`authService.clearSession()`), reset `AuthContext` state (`isAuthenticated: false`, `user: null`, `session: null`, `permissions: []`, `activeModules: []`), and redirect the browser to `/login?redirectTo=<encodedPathWithSearch>`.
- **REQ-E-004** WHEN a single-flight refresh request settles (either fulfilled or rejected), the system SHALL clear the in-flight promise reference in a `finally` block so subsequent future expirations can initiate a new refresh.

### State-driven (While)

- **REQ-S-001** WHILE a refresh request is already in flight in the single-flight coordinator, the system SHALL coalesce all concurrent `UNAUTHENTICATED` / HTTP `401` callers onto that same promise so that **at most one** `POST /api/auth/refresh` (or mock `refreshSession` mutation) call is issued.
- **REQ-S-002** WHILE the browser is already on a public auth route (`/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify-email`), the system SHALL clear expired session state on unrecoverable refresh failure without issuing a redundant redirect to `/login`.
- **REQ-S-003** WHILE a session-expired logout/redirect is already in progress, the system SHALL suppress duplicate logout/redirect invocations triggered by other concurrently failing requests.

### Unwanted (If / Then)

- **REQ-N-001** IF a replayed GraphQL request after a successful refresh still returns HTTP `401` or `extensions.code === 'UNAUTHENTICATED'`, THEN the system SHALL NOT trigger a second refresh attempt; it SHALL execute the clean session-expired logout flow and propagate `GraphQLClientError`.
- **REQ-N-002** IF `executeGraphQL` is called with `options.token === null` or `options.skipAuthRefresh === true` (including public auth mutations `signIn`, `signUp`, `refreshSession`, `verifyEmail`, `resendVerificationEmail`, `requestPasswordReset`, `resetPassword`, and `signOut`), THEN the system SHALL bypass reactive refresh and propagate `GraphQLClientError` directly.
- **REQ-N-003** IF `POST /api/auth/refresh` fails with HTTP `503` or a transient network/timeout error (`NETWORK_ERROR` / `TIMEOUT_ERROR`), THEN the system SHALL NOT wipe stored session state or force a logout redirect; it SHALL propagate a `GraphQLClientError` reflecting the transient failure.
- **REQ-N-004** IF the current URL path fails `sanitizeRedirectPath` validation (e.g. protocol-relative or control characters), THEN the system SHALL omit `redirectTo` and redirect to `/login`.

### Optional (Where)

- **REQ-O-001** WHERE `NODE_ENV !== 'production'` and `NEXT_PUBLIC_ENABLE_E2E_MOCKS === 'true'` (E2E mock mode), the system SHALL route single-flight refresh through the mock `REFRESH_SESSION_MUTATION` call with `{ token: null, skipAuthRefresh: true }` so mock-mode E2E suites work identically without recursion.

## Acceptance criteria

- **AC-001** GIVEN an active authenticated session whose `accessToken` has expired and 5 GraphQL requests fire concurrently and receive `UNAUTHENTICATED`, WHEN the interceptor handles them, THEN exactly 1 `POST /api/auth/refresh` request is sent, all 5 original requests are replayed once with the rotated `accessToken`, and all 5 resolve with their expected data.
- **AC-002** GIVEN an authenticated GraphQL request that receives HTTP `401`, WHEN `POST /api/auth/refresh` succeeds with a new `accessToken`, THEN the request is replayed once with the new token and resolves normally.
- **AC-003** GIVEN an authenticated GraphQL request that receives `UNAUTHENTICATED`, WHEN `POST /api/auth/refresh` returns `401`, THEN `authService.clearSession()` is called, `AuthContext` resets to unauthenticated, the browser navigates once to `/login?redirectTo=<sanitizedCurrentPathAndSearch>`, and `GraphQLClientError` is thrown.
- **AC-004** GIVEN an authenticated GraphQL request that receives `UNAUTHENTICATED`, WHEN `POST /api/auth/refresh` succeeds and the single retry also receives `UNAUTHENTICATED`, THEN no second refresh occurs, the clean logout/redirect executes once, and `GraphQLClientError` is thrown.
- **AC-005** GIVEN a request invoked with `{ token: null }` or `{ skipAuthRefresh: true }` (including `signIn` and `signOut`), WHEN it receives `UNAUTHENTICATED` or HTTP `401`, THEN no refresh is attempted and `GraphQLClientError` is thrown immediately.
- **AC-006** GIVEN an authenticated GraphQL request that receives `UNAUTHENTICATED`, WHEN `POST /api/auth/refresh` returns `503` or throws a network error, THEN stored session state is preserved, no redirect to `/login` occurs, and a `GraphQLClientError` is thrown.
- **AC-007** GIVEN Playwright E2E coverage (mock/live), WHEN a user's access token expires mid-session and they perform an action on a protected page, THEN the session rotates transparently and the action completes without losing screen state; WHEN the refresh token is also revoked/invalid, THEN the user is logged out cleanly and redirected to `/login?redirectTo=...`.

## Out of scope

- Proactive background refresh timers, `visibilitychange`/`online` listeners, and cross-tab `BroadcastChannel` synchronization (covered by `TICK-100`).
- Next.js `src/middleware.ts` server-side refresh-before-redirect flow and cookie lifetime decoupling (covered by `TICK-101`).
- Removing `accessToken` from `localStorage` or proxying all GraphQL traffic through a Next.js BFF (tracked separately under `TICK-097` / follow-up).
- Any schema, resolver, or error-code changes in `forge-backend`.

## Assumptions

- `forge-backend` continues to return GraphQL errors with `extensions.code === 'UNAUTHENTICATED'` for expired/invalid Bearer tokens (`src/shared/auth/auth.errors.ts:49-53`) and `POST /api/auth/refresh` continues to return HTTP `401` for invalid/missing refresh tokens and HTTP `503` for upstream outages (`src/app/api/auth/refresh/route.ts:31-100`).
- `authService.refreshSession()` already persists the rotated session via `authService.saveSession(nextSession)` before resolving, so subsequent requests automatically read the updated token.

## Open questions

- None.
