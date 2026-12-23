# EARS Specification: Upgrade Next.js to 16.5.1+, remediate forge-front dependencies, and restore E2E toolchain

- **Source Ticket**: .agents/tickets/backlog/TICK-096-upgrade-nextjs-dependencies-and-restore-front-e2e.md
- **Repository**: forge-front
- **Domain**: forge-front
- **Date**: 2026-12-09
- **Format**: EARS (Easy Approach to Requirements Syntax)
- **Status**: Approved

## Context

The `TICK-011` audit (`T002`/`T003`) found `next@16.1.1` affected by Critical/High advisories (unauthenticated RCE in `use cache`, Middleware bypass, `postcss`/`sharp`), `react-use@17.6.0` (`js-cookie` High), and stale `node_modules` missing `@playwright/test`, `msw`, and `luxon`, which blocked `tsc --noEmit`, `lint`, `test:mocks`, and `e2e:mock`.

## EARS Requirements

- **REQ-U-001** The system SHALL upgrade `next` to `16.5.1` (resolving Critical RCE/Middleware advisories plus `postcss` and `sharp`) and `react-use` to `17.6.1`.
- **REQ-U-002** The system SHALL synchronize `forge-front/node_modules` and Playwright Chromium binaries so `tsc --noEmit`, `lint`, `test:mocks`, `e2e:mock`, and `next build` execute cleanly.
- **REQ-N-001** IF `npm audit` reports zero Critical/High runtime vulnerabilities after upgrading, THEN the dependency gate SHALL pass; any remaining dev-only build-tool advisories (e.g., `@iconify/tools` major bump) SHALL be documented or remediated without breaking `build:icons`.

## Acceptance criteria

- **AC-001** GIVEN `forge-front` on `fix/TICK-096-upgrade-nextjs-and-e2e-toolchain`, WHEN `npm audit --json` runs, THEN `next`, `postcss`, `sharp`, `react-use`, and `cross-spawn` report 0 advisories.
- **AC-002** GIVEN synchronized `node_modules` and Playwright browser, WHEN `tsc --noEmit`, `npm run lint`, `npm run test:mocks`, `npm run e2e:mock`, and `npm run build` run, THEN all checks pass.
