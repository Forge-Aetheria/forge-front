# Specification · TICK-101

- **Source Ticket**: `.agents/tickets/backlog/TICK-101-front-middleware-refresh-before-login-redirect.md` (GitHub issue #89)
- **Repository**: `forge-front`

## Requirements

- **REQ-U-001** The BFF SHALL keep the refresh token HttpOnly, SameSite=Lax, Secure in production and scoped to `/api/auth`. It SHALL issue a 30-day HttpOnly session indicator at `/` when setting a refresh token, and clear the indicator on logout or terminal refresh rejection.
- **REQ-E-001** WHEN a protected navigation has an expired or missing access cookie and a session indicator, the middleware SHALL send it to the restore endpoint with its internal pathname and search parameters. WHEN there is no indicator, it SHALL redirect to login with the same return target.
- **REQ-E-002** WHEN the restore endpoint rotates a valid session, it SHALL issue the access, refresh and indicator cookies and redirect to the sanitized return target. WHEN the refresh cookie is missing or rejected, it SHALL clear all three cookies and redirect to login.
- **REQ-N-001** IF the refresh provider is unavailable, THEN the navigation SHALL reach a terminal login page with `reason=auth_unavailable` and the return target. The refresh cookie SHALL remain available for retry. Auth responses SHALL use `Cache-Control: no-store`.
- **REQ-N-002** IF the proposed return target is external, or resolves to login or an API route, THEN restore SHALL use `/home`.
- **REQ-E-003** WHEN the user navigates to the root, the middleware SHALL target home after authentication and login otherwise. A normal login visit with a session indicator SHALL attempt restore. A login visit marked as a failed restore and the register, password-recovery and verification routes SHALL be allowed to render.
- **REQ-E-004** WHEN the client mounts after a server rotation, it SHALL adopt the access session from the BFF before authenticated queries and keep the refresh token out of browser storage. A terminal login SHALL not initiate rotation during hydration.

## Acceptance criteria

1. Protected navigation with no session indicator redirects to login and retains query parameters. A protected route with an expired JWT and an indicator reaches the restore handler.
2. A successful restore rotates the cookies, hydrates the new access session and returns to the protected URL without navigating through login. An invalid or absent refresh cookie clears all three cookies.
3. A transient upstream failure leads to login once and keeps the refresh session. External and recursive return targets are rejected. The root and public auth routes follow the documented rules.
