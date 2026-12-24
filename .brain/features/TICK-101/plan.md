# Implementation plan · TICK-101

Keep the access cookie short-lived and add a non-secret HttpOnly session indicator. This preserves the existing narrow refresh-cookie scope and lets middleware distinguish an expired access session from an anonymous visit. Extending the access cookie past JWT expiry would keep expired credentials in the browser. A session that already lost its access cookie before deployment cannot be discovered by page middleware until the indicator is issued by login or renewal. An existing browser with a usable access cookie can receive the indicator during hydration.

| HTTP interface | Contract |
| --- | --- |
| `GET /api/auth/refresh-redirect?redirectTo=…` | Same-origin 307 to the validated page or `/home` after rotation. Missing or rejected refresh clears the auth cookies and redirects to login. Provider failure redirects to login with `reason=auth_unavailable` and retains the refresh cookie. Responses are private and uncached. |
| `GET /api/auth/session` | Returns the current access session only, derived from the usable access cookie, or 401 when there is none. Does not rotate tokens. Responses are private and uncached. |
| `POST /api/auth/session`, `DELETE /api/auth/session`, `POST /api/auth/refresh` | Preserve existing request and successful response shapes. Issue or clear the indicator with the refresh cookie. Preserve the 401/503 distinction for refresh. |

- `src/middleware.ts` applies the page navigation rules using the existing redirect sanitizer. `src/libs/authCookies.ts` centralizes cookie attributes and reads access-token expiry. The middleware's structural expiry check is for routing. The backend continues to validate the access token for authorization.
- `src/libs/serverAuthRefresh.ts` reuses the backend GraphQL mutation for both refresh endpoints. Refresh sends only the scoped cookie upstream. A 401 or rejected rotation clears local cookies. A transient provider error leaves them available for retry.
- `src/services/authService.ts` and `src/contexts/AuthContext.tsx` reconcile browser storage with the BFF on mount. The existing mock path remains available to tests that seed browser-only sessions.
- `tests/e2e/mock/session-restore.spec.ts` exercises the real middleware and BFF with a local GraphQL fixture. Test the expired-cookie reload, return URL, hydration, cookie attributes, terminal and transient errors, and route exclusions. Existing mock auth tests remain regression coverage.
- Concurrent server and browser rotations can race at the upstream provider. Retain TICK-100 client coordination, reuse a fresh access cookie on a repeated restore request, and terminate cleanly if the provider rejects a consumed refresh token.
