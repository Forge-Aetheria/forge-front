# Technical Plan: Upgrade Next.js to 16.5.1+, remediate forge-front dependencies, and restore E2E toolchain

- **Ticket**: .agents/tickets/backlog/TICK-096-upgrade-nextjs-dependencies-and-restore-front-e2e.md
- **Repository**: forge-front
- **Domain**: forge-front
- **Spec**: `.brain/features/TICK-096/spec.md`
- **Date**: 2026-12-09

## Summary
Bump `next` to `16.5.1` and `react-use` to `17.6.1` in `package.json`, run `npm install` + `npm audit fix`, install Playwright Chromium if missing, and verify `tsc --noEmit`, `lint`, `test:mocks`, `e2e:mock`, and `next build`.
