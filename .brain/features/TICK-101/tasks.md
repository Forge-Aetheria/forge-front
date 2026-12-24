# Tasks · TICK-101

- [x] T001 `src/libs/authCookies.ts` `src/libs/serverAuthRefresh.ts` `src/app/api/auth/session/route.ts` `src/app/api/auth/refresh/route.ts` `src/app/api/auth/refresh-redirect/route.ts` Implement shared cookie, read, and rotation handling. Covers REQ-U-001, REQ-E-002, REQ-E-004, REQ-N-001, REQ-N-002.
- [x] T002 `src/middleware.ts` Implement safe restore, root and public-route rules. Covers REQ-E-001, REQ-E-003, REQ-N-001, REQ-N-002. Depends on T001.
- [x] T003 `src/services/authService.ts` `src/contexts/AuthContext.tsx` Reconcile client state without requesting another rotation on mount. Covers REQ-E-004. Depends on T001.
- [x] T004 `tests/e2e/mock/session-restore.spec.ts` Exercise the acceptance scenarios and run existing authentication and type checks. Covers REQ-U-001, REQ-E-001, REQ-E-002, REQ-E-003, REQ-E-004, REQ-N-001, REQ-N-002. Depends on T001–T003.
