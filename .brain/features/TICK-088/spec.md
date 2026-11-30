# EARS Specification: FE-TEST: profundizar la cobertura live y reducir la allowlist de operaciones

- **Ticket**: .agents/tickets/backlog/TICK-088-forge-front-fe-test-profundizar-cobertura-live.md
- **Repository**: forge-front
- **Domain**: forge-front
- **Date**: 2026-11-29
- **Format**: EARS (Easy Approach to Requirements Syntax)
- **Status**: Draft

## Context

The live E2E suite records GraphQL operations through the page network recorder
(`tests/e2e/live/helpers/fixtures.ts` → `recordOperation`) and the coverage gate compares executed
operations against `tests/e2e/live/coverage/operations.manifest.json` (159 operations: 99 mutations,
60 queries) and `operations.allowlist.json`.

Current state (after TICK-085/086/087/089):

- 46 operations are executed by live specs; **113 are allowlisted**.
- Most allowlist reasons are generic: "State-changing operation that needs a prepared document or
  precondition not seeded" and "Read operation not reached by the covered views/fixtures". They do not
  identify the module, missing precondition or why a deterministic flow is impossible.
- Existing specs cover narrow flows: `inventory.spec.ts` (product template CRUD),
  `accounting.spec.ts` (rate upsert, accounts read), `purchases.spec.ts` (purchase quote create/read),
  `contacts.spec.ts` (partner CRUD), `sales.spec.ts` (sales quote create/read/list + views),
  `pos.spec.ts` (shift open/read/close).
- The report (`tests/e2e/live/coverage/report.json`) exposes covered/excluded/uncovered counts but no
  operations coverage percentage or pending list.
- The live environment is deterministic: seeded tenant/admin/fixtures from TICK-084, real backend and
  Next server; helpers `liveGraphql` and `fixtures` provide authenticated requests and error guards.

Goal: add deterministic live flows that create and re-read data for prioritized inventory, accounting
and IAM operations, remove those operations from the allowlist, and leave only irreproducible/external
operations with specific reasons. View-depth assertions and the view allowlist belong to TICK-089.

## EARS Requirements

### Ubiquitous

- **REQ-U-001** The system SHALL keep every manifest operation either executed by a live spec or listed
  in `operations.allowlist.json` with a reason.
- **REQ-U-002** Every remaining allowlist entry SHALL have a specific reason naming the module,
  precondition or external effect that prevents a deterministic live flow (no generic fallback text).
- **REQ-U-003** The coverage report SHALL include the operations coverage percentage and the list of
  pending (allowlisted) operations grouped/traceable for follow-up.
- **REQ-U-004** New live flows SHALL use the deterministic TICK-084 fixtures, unique markers for
  created data, and clean up or tolerate repeat runs without breaking the shared seeded tenant.
- **REQ-U-005** New live flows SHALL exercise real backend create/read (and update/cancel where
  applicable) operations, not only renders.
- **REQ-U-006** The system SHALL keep `e2e:mock` independent and green.
- **REQ-U-007** The system SHALL NOT change product code under `src/**`; changes are limited to
  `tests/e2e/live/**`, coverage files and the coverage script.

### Event-driven (When)

- **REQ-E-001** WHEN the live inventory flow runs, the system SHALL execute and record deterministic
  operations for categories, stock locations, warehouses, units of measure, adjustments and warehouse
  operations (create/update/delete and read as applicable).
- **REQ-E-002** WHEN the live accounting flow runs, the system SHALL execute and record deterministic
  operations for journals/journal entries (create/post/cancel or reverse), customer/supplier invoices,
  payments, credit notes and report queries, including their reads.
- **REQ-E-003** WHEN the live IAM flow runs, the system SHALL execute and record deterministic
  operations for tenant users and roles (create/update/deactivate, assign/revoke roles, set
  permissions, read user/roles), using the seeded admin.
- **REQ-E-004** WHEN an operation is exercised by a new flow, the system SHALL call `recordOperation`
  with its exact GraphQL operation name.
- **REQ-E-005** WHEN a newly covered operation is removed from `operations.allowlist.json`, the
  coverage gate SHALL pass.
- **REQ-E-006** WHEN a flow creates a document, it SHALL re-read it and assert persisted fields before
  finishing.

### State-driven (While)

- **REQ-S-001** WHILE flows depend on seeded entities (tenant, admin, category, template, variant,
  warehouse, location, customer, supplier, terminal), the system SHALL resolve them from
  `helpers/fixtures-data.ts`.
- **REQ-S-002** WHILE an operation requires a precondition (e.g. a draft document), the same spec SHALL
  create that precondition within the flow.
- **REQ-S-003** WHILE operations have irreversible external effects (auth emails, platform-admin,
  external BCV provider), the system SHALL keep them allowlisted with a specific reason.

### Unwanted (If / Then)

- **REQ-N-001** IF an operation is neither executed nor allowlisted, THEN the coverage gate SHALL fail.
- **REQ-N-002** IF an allowlist entry lacks a specific reason or keeps the legacy generic text, THEN
  the gate/review SHALL reject it.
- **REQ-N-003** IF a live flow fails mid-way, THEN the suite SHALL not corrupt the shared seeded
  fixtures used by other specs (cleanup or unique data only).
- **REQ-N-004** IF an operation cannot be made deterministic, THEN it SHALL remain allowlisted with an
  explicit external-effect/precondition reason rather than being force-covered.
- **REQ-N-005** IF view-depth assertions or the view allowlist are touched, THEN this is scope drift
  (TICK-089 owns them).

### Optional (Where)

- **REQ-O-001** WHERE POS settings/shift extra operations are deterministic, the system MAY extend the
  existing POS flow.
- **REQ-O-002** WHERE a document state machine allows cancel/reverse, the system SHALL cover the
  deeper transition if the seeded/created precondition is reproducible.

## Acceptance criteria

- **AC-001** The operations allowlist is reduced substantially (target: at least 20 operations moved
  from allowlist to executed), and every remaining entry has a specific, non-generic reason.
- **AC-002** Live specs create and re-read real data in inventory, accounting and IAM.
- **AC-003** The prioritized operations have live specs that assert real created/read data, independent
  of view assertions.
- **AC-004** `e2e:live`, `e2e:coverage` and `e2e:mock` remain green.
- **AC-005** `report.json` exposes the operations coverage percentage and the pending (allowlisted)
  operations list.

## Out of scope

- Deep view data assertions, view allowlist and sales view restoration — TICK-089.
- Product/UI changes under `src/**`.
- New backend seeds or contract changes; flows use the existing TICK-084 deterministic fixtures.
- Operations with irreversible external effects (auth emails, platform admin, live BCV provider) beyond
  keeping specific allowlist reasons.

## Assumptions

- The seeded E2E admin holds all required permissions for inventory, accounting and IAM operations.
- The live environment exposes the mutations/queries named in `operations.manifest.json` and the
  helpers (`liveGraphql`, `executeGraphql`) can call them with the admin token.
- Created documents can use unique markers (timestamps) to avoid collisions across reruns.
- The reported coverage percentage is computed from manifest vs executed vs allowlist, consistent with
  the existing gate semantics.

## Open questions

- Exact target reduction: AC-001 sets a minimum of 20 operations; confirm whether to push further per
  module in this ticket or list the remainder as follow-ups.
- Should the gate actively reject the two legacy generic reason strings, or only require non-empty
  reasons with a review convention?
