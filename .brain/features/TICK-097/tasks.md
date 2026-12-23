# Tasks: Harden forge-front auth token storage, Next.js middleware, and HTTP security headers

- **Ticket**: .agents/tickets/backlog/TICK-097-harden-front-auth-middleware-and-security-headers.md
- **Repository**: forge-front
- **Plan**: `.brain/features/TICK-097/plan.md`
- **Date**: 2026-12-14

## Tasks

- [x] T001 `src/app/api/auth/session/route.ts` Add BFF `HttpOnly; SameSite=Lax` (+ `Secure` in prod) session & refresh endpoints (`/api/auth/session`, `/api/auth/refresh`) and update `src/services/authService.ts` to stop persisting `refreshToken` in `localStorage` or writing `document.cookie` in production (`HIGH-FE-01`).
- [x] T002 `src/middleware.ts` Remove `pathname.includes('.')` bypass, validate JWT structure and `exp` claim, sanitize `redirectTo` via `src/utils/redirect.ts` (wired in `src/views/Login.tsx`), and guard `serverHelpers.ts` + `MockProvider.tsx` (`HIGH-FE-02`, `MED-FE-01`, `MED-FE-04`, `MED-FE-05`).
- [x] T003 `next.config.ts` Configure HTTP security headers (`X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `CSP`, `HSTS`), remove permanent 308 `/` redirect, and add Playwright security E2E tests in `tests/e2e/mock/auth.spec.ts` (`HIGH-FE-03`).
