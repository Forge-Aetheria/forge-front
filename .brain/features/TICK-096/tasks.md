# Tasks: Upgrade Next.js to 16.5.1+, remediate forge-front dependencies, and restore E2E toolchain

- **Ticket**: .agents/tickets/backlog/TICK-096-upgrade-nextjs-dependencies-and-restore-front-e2e.md
- **Repository**: forge-front
- **Plan**: `.brain/features/TICK-096/plan.md`
- **Date**: 2026-12-09

## Tasks

- [x] T001 `package.json` Upgrade `next` to `16.5.1` and `react-use` to `17.6.1`, run `npm install` and `npm audit fix` (`REQ-U-001`, `REQ-N-001`).
- [x] T002 `package-lock.json` Verify Playwright Chromium installation and run `tsc --noEmit`, `npm run lint`, `npm run test:mocks`, `npm run e2e:mock`, and `npm run build` (`REQ-U-002`, `AC-001`, `AC-002`).
