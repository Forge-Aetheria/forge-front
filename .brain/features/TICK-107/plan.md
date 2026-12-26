# Technical Plan: Align inventory UI flows for receipts, stock adjustments, and kardex with backend GraphQL contracts

- **Ticket**: .agents/tickets/backlog/TICK-107-inventory-ui-receipts-adjustments-kardex-contract.md
- **Repository**: forge-front
- **Domain**: shared
- **Spec**: `.brain/features/TICK-107/spec.md`
- **Date**: 2026-12-24

## Summary

Align the `forge-front` inventory GraphQL layer, services, adapters, and views with the existing `forge-backend` GraphQL contract (`.brain/features/TICK-107/contract.md`) so the full receipt → adjustment → Kardex workflow executes end-to-end through the UI without bypassing forms:

1. **Warehouse operations (`REQ-U-001`, `REQ-E-001..004`, `REQ-S-001`, `REQ-N-001`, `REQ-O-001`)**: Resolve and submit `sourceLocationId` / `targetLocationId` from the selected warehouse's active locations in `OperationOrderDetailView.tsx` and `operationOrdersService.ts`; expose `scheduleWarehouseOperation` in `inventory.gql.ts` and `operationOrdersService.ts` and schedule newly created operations (or `DRAFT` orders before validation) so they reach a validatable state (`PENDING` / `WAITING`).
2. **Inventory adjustments (`REQ-U-002`, `REQ-E-005`, `REQ-N-002`)**: Remove the English enum translation in `applyStockAdjustment` (`inventoryService.ts`) and align `serializeAdjustmentInput` (`inventoryAdapter.ts`) to transmit the canonical backend `AdjustmentReason` values (`CONTEO_FISICO`, `ROTURA_MERMA`, `CADUCIDAD`, `CONSUMO_INTERNO`, `CORRECCION_SISTEMA`).
3. **Kardex ledger (`REQ-U-003`, `REQ-E-006`, `REQ-S-002`, `REQ-N-003`, `REQ-O-002`)**: Extend `GET_KARDEX_QUERY` with `runningBalance { quantity valueUsd valueVes asOf }`, implement a real `GqlStockMove → StockMovement` mapper, replace the `getStockMovements` stub in `inventoryService.ts` with real `kardex(variantId, state: DONE)` queries (per selected product's variants or merged across active physical variants for `'ALL'`), and wire `InventoryKardexView.tsx` to reload/display real movements and surface errors safely.

## Technical context

- **Stack**: Next.js `16.5.1`, React `19.2.3`, TypeScript `5.9.3`, MUI `7.3.6`, Tailwind CSS `4.1.17`.
- **Dependencies**: No new packages required. Uses existing `@/libs/graphqlClient` (`executeGraphQL`), `GET_WAREHOUSES_QUERY`, `GET_KARDEX_QUERY`, `CREATE_WAREHOUSE_OPERATION_MUTATION`, `VALIDATE_WAREHOUSE_OPERATION_MUTATION`, `CREATE_INVENTORY_ADJUSTMENT_MUTATION`, and `APPLY_INVENTORY_ADJUSTMENT_MUTATION`.
- **Persistence**: N/A in `forge-front` (all persistence is handled by `forge-backend` via Prisma/PostgreSQL).
- **Testing**:
  - Static checks: `npm run lint` and `npx tsc --noEmit` in `sidecars/forge-front`.
  - Mock E2E: `npm run e2e:mock` (`playwright.mock.config.ts`).
  - Live E2E: `npm run e2e:live -- tests/e2e/live/inventory-receipt-adjustment.spec.ts` (`playwright.live.config.ts`) and `npm run e2e:coverage`.
- **Constraints**: Zero breaking changes to `forge-backend` GraphQL schema; strict TypeScript typing; preserve existing UI layout and `EmptyTableState` conventions (`TICK-002`, `TICK-005`, `TICK-007`, `TICK-009`, `TICK-010`).

## Architecture decisions

- **ADR-001**: **Reuse `Warehouse.locations` from `GET_WAREHOUSES_QUERY` with an optional location selector (defaulting to the first active location)** — `GET_WAREHOUSES_QUERY` already loads `locations { id code name completePath warehouseId isActive }` per warehouse. Deriving `sourceLocationId`/`targetLocationId` from the selected warehouse's active locations (with a location `<CustomTextField select>` visible when multiple active locations exist, or showing the active location) avoids extra network calls and satisfies `REQ-E-001..003`, `REQ-N-001`, and `REQ-O-001`. *Rejected alternative*: fetching `fetchStockLocations()` separately on submit and blindly picking the first tenant location, which could mismatch the warehouse selected by the user.
- **ADR-002**: **Schedule `DRAFT` operations via `scheduleWarehouseOperation` immediately after `createWarehouseOperation` (and guard `DRAFT` orders on detail view)** — `WarehouseOperationService.create` always persists `DRAFT`, while `validate` requires `PENDING | WAITING | READY | LATE`. Calling `scheduleWarehouseOperation(created.id, scheduledAtIso)` inside `createWarehouseOperationOrder` when `fecha_programada` is provided (and also exposing `scheduleWarehouseOperationOrder` in `OperationOrderDetailView.tsx` if an existing `DRAFT` order is opened) makes UI-created receipts immediately validatable without modifying backend state-machine rules (`REQ-E-004`, `REQ-S-001`). *Rejected alternative*: changing `forge-backend` to allow validating `DRAFT` directly, which would violate the documented `BE-INV-04` state machine.
- **ADR-003**: **Use canonical Spanish `AdjustmentReason` literals end-to-end without translation** — `forge-backend` Prisma/GraphQL enum and `InventoryAdjustmentsView.tsx` already share the exact same 5 literals (`CONTEO_FISICO`, `ROTURA_MERMA`, `CADUCIDAD`, `CONSUMO_INTERNO`, `CORRECCION_SISTEMA`). Removing the obsolete English mapping table in `inventoryService.ts` and `inventoryAdapter.ts` eliminates the mismatch cleanly (`REQ-U-002`, `REQ-E-005`). *Rejected alternative*: renaming the backend Prisma enum to English, which would require a DB migration and break existing backend tests and fixtures.
- **ADR-004**: **Aggregate `kardex(variantId, state: DONE)` per active physical variant in `forge-front` without modifying `forge-backend`** — `StockMoveResolver.kardex` already computes `runningBalance { quantity valueUsd valueVes asOf }` per variant without N+1 (`InventoryRunningBalanceService`). Querying `GET_KARDEX_QUERY` for the selected product's variants (or active physical variants from `getInventoryTemplates()` when `selectedProductId === 'ALL'`, with bounded concurrency) solves the empty Kardex screen immediately with zero backend changes (`REQ-U-003`, `REQ-E-006`, `REQ-O-002`). *Rejected alternative*: adding a new global `stockMoves` GraphQL query in `forge-backend` right now, which increases cross-repo blast radius and is unnecessary for the current catalog scale (`<= 100` templates).

## Changes by layer

| Layer | File or module | Change |
| --- | --- | --- |
| Contract or API | `sidecars/forge-front/src/graphql/inventory.gql.ts` | Add `SCHEDULE_WAREHOUSE_OPERATION_MUTATION`; include `sourceLocationId` and `targetLocationId` in `GET_WAREHOUSE_OPERATIONS_QUERY`, `GET_WAREHOUSE_OPERATION_QUERY`, and `CREATE_WAREHOUSE_OPERATION_MUTATION`; add `runningBalance { quantity valueUsd valueVes asOf }` to `GET_KARDEX_QUERY`. |
| Contract or API | `sidecars/forge-front/src/types/inventoryDto.ts` | Extend `GqlStockMove` with `LANDED_COST` move type and optional `runningBalance` object (`quantity`, `valueUsd`, `valueVes`, `asOf`). |
| Domain or service | `sidecars/forge-front/src/services/adapters/inventoryAdapter.ts` | Update `serializeAdjustmentInput` `reason` type to `AdjustmentReason` (`CONTEO_FISICO \| ROTURA_MERMA \| CADUCIDAD \| CONSUMO_INTERNO \| CORRECCION_SISTEMA`); add `mapGqlStockMoveToFrontend` helper for Kardex rows. |
| Domain or service | `sidecars/forge-front/src/services/inventory/operationOrdersService.ts` | Accept and forward `ubicacion_origen_id` (`sourceLocationId`) and `ubicacion_destino_id` (`targetLocationId`) in `createWarehouseOperationOrder`; invoke `SCHEDULE_WAREHOUSE_OPERATION_MUTATION` after creation when `fecha_programada` is provided; export `scheduleWarehouseOperationOrder`. |
| Domain or service | `sidecars/forge-front/src/services/inventoryService.ts` | Remove English enum remapping in `applyStockAdjustment` (pass `input.motivo` directly); replace `getStockMovements` stub with real `GET_KARDEX_QUERY` (`state: 'DONE'`) lookup and mapping using `mapGqlStockMoveToFrontend`. |
| Client or UI | `sidecars/forge-front/src/views/inventory/OperationOrderDetailView.tsx` | Track `originLocId` and `destLocId` derived from selected warehouse's active locations (with selector when multiple active locations exist), validate active location presence before submit (`REQ-N-001`), pass location IDs to `createWarehouseOperationOrder`, and handle `DRAFT` scheduling before validation (`REQ-S-001`). |
| Client or UI | `sidecars/forge-front/src/views/inventory/InventoryKardexView.tsx` | Pass `selectedProductId` (or load via updated `getStockMovements`), handle loading/error states cleanly (`REQ-S-002`, `REQ-N-003`), and render real receipt and adjustment movements. |
| Testing | `sidecars/forge-front/tests/e2e/live/inventory-receipt-adjustment.spec.ts` | Update live E2E test and coverage allowlists to drive receipt creation, validation, adjustment application, and `/inventory/kardex` verification through the UI. |

## Cross-sidecar integration

This feature consumes the existing `forge-backend` GraphQL contract documented in [contract.md](file:///home/solo/Proyectos/forge/erp-forge/forge-brain/sidecars/forge-front/.brain/features/TICK-107/contract.md). No changes to `forge-backend` resolvers or Prisma schema are required under ADR-001 through ADR-004.

## Testing strategy

- **Unit / Static**:
  - `npx tsc --noEmit` in `sidecars/forge-front` to verify strict TypeScript parity across DTOs, adapters, services, and views.
  - `npm run lint` in `sidecars/forge-front` to verify ESLint compliance.
- **Integration (Mock E2E)**:
  - `npm run e2e:mock` in `sidecars/forge-front` to verify no regressions in mocked flows.
- **Manual or Live E2E**:
  - `npm run e2e:live -- tests/e2e/live/inventory-receipt-adjustment.spec.ts` against running `forge-backend` + `forge-front`, verifying:
    1. Receipt creation from `/inventory/operations/receipts/create` sends `targetLocationId`, schedules out of `DRAFT`, validates `+5` units (`AC-001`).
    2. Adjustment creation/application from `/inventory/adjustments` sends `CONTEO_FISICO` (and supports all 5 reasons) and deducts `-2` units (`AC-002`).
    3. `/inventory/kardex` displays both `DONE` movements with accurate references, quantities, and running balances (`AC-003`, `AC-004`).

## Risks and mitigation

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Warehouse has no active non-frozen location in seed/prod data | Receipt/delivery creation blocked | Validate active locations in UI with a clear error message (`REQ-N-001`) and fall back to `fetchStockLocations()` filtered by `warehouseId` if `warehouse.locations` is empty. |
| `scheduleWarehouseOperation` receives a future date vs current date | `PENDING` vs `WAITING` status | Both `PENDING` and `WAITING` are validatable in `WarehouseOperationService.validate` (`lines 285-294`); normalize date to ISO string cleanly. |
| Large number of variants when `selectedProductId === 'ALL'` in Kardex | Parallel GraphQL fan-out latency | Deduplicate variant IDs, filter out `service` templates, and batch `GET_KARDEX_QUERY` requests with bounded concurrency (e.g., chunks of 6). |
| Missing `valuations` or `runningBalance` on legacy `StockMove` rows | NaN or crash in Kardex table | Default missing cost/valuation fields to `0` in `mapGqlStockMoveToFrontend` (`REQ-N-003`). |
