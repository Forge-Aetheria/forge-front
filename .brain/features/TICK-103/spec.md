# Specification · TICK-103

- **Source Ticket**: `.agents/tickets/backlog/TICK-103-front-cross-spawn-dependency-advisories.md`
- **Repository**: `forge-front`

## Requirements

- **REQ-U-001** The npm dependency graph SHALL resolve every `cross-spawn` instance to a version outside the affected ranges in GHSA-ghv9-86vm-4v8m, GHSA-m6qr-m48x-3xhh and GHSA-w3gc-668g-rf8f.
- **REQ-U-002** The dependency update SHALL preserve the existing direct dependency declarations and the npm ranges of its parent packages when a compatible fixed release is available.
- **REQ-E-001** WHEN the updated lockfile is installed with `npm ci`, the project SHALL expose the patched resolution and pass the mock self-test and Playwright mock suite.

## Acceptance

1. Identify every parent with `npm explain cross-spawn` and verify the lockfile resolution on a clean npm install.
2. Confirm the selected release satisfies both parent ranges and lies outside all three vulnerable ranges. Audit the patched public dependency in isolation.
3. Run the development mock scripts and Chromium mock suite. Compare lint with the known main baseline.
