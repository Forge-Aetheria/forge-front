# Implementation plan · TICK-103

The current lockfile resolves development-only `cross-spawn@7.0.6` for `eslint@8.57.1` (`^7.0.2`) and `foreground-child@3.3.1` (`^7.0.6`). The three advisory ranges require at least `7.1.1`. Use the available compatible patch release `7.1.2`.

- Update only the npm resolution in `package-lock.json` using a targeted npm update. An override or direct dependency would add unnecessary constraints because both existing ranges admit the fixed version.
- Compare the resulting lockfile with main and keep only the package resolution and dependencies needed by the fixed release.
- Use a clean install for `npm explain cross-spawn`, `npm run test:mocks`, lint and the full Playwright mock suite. Audit an isolated public package tree containing the exact fixed release so registry requests contain no project dependency inventory.
