# EARS Specification: Align inventory UI flows for receipts, stock adjustments, and kardex with backend GraphQL contracts

- **Source Ticket**: .agents/tickets/backlog/TICK-107-inventory-ui-receipts-adjustments-kardex-contract.md
- **Contract**: .brain/features/TICK-107/contract.md
- **Repository**: forge-front
- **Domain**: shared
- **Date**: 2026-12-24
- **Format**: EARS (Easy Approach to Requirements Syntax)
- **Status**: Draft

## Context

Live E2E testing under `TICK-011` (`sidecars/forge-front/tests/e2e/live/inventory-receipt-adjustment.spec.ts`) validated that `forge-backend` inventory rules, stock quant updates, and Kardex valuation layers work correctly, but three frontend integration defects prevent executing the end-to-end flow through the `forge-front` UI:

1. **Warehouse operation creation omits required locations and lacks `DRAFT` scheduling:** `WarehouseOperationService.assertLocations` (`sidecars/forge-backend/src/modules/inventory/services/warehouse-operation.service.ts`) requires `targetLocationId` for `RECEIPT`, `sourceLocationId` for `DELIVERY`, and both for `INTERNAL_TRANSFER`. `OperationOrderDetailView.tsx` and `operationOrdersService.ts` only send `sourceWarehouseId` and `targetWarehouseId`. Furthermore, `createWarehouseOperation` creates records in `DRAFT`, whereas `validateWarehouseOperation` only accepts `PENDING`, `WAITING`, `READY`, or `LATE`, and `operationOrdersService.ts` does not call `scheduleWarehouseOperation`.
2. **Inventory adjustment reason enum mismatch:** `forge-backend` defines `AdjustmentReason` (`CONTEO_FISICO`, `ROTURA_MERMA`, `CADUCIDAD`, `CONSUMO_INTERNO`, `CORRECCION_SISTEMA`). `InventoryAdjustmentsView.tsx` already uses these values, but `applyStockAdjustment` (`src/services/inventoryService.ts`) and `serializeAdjustmentInput` (`src/services/adapters/inventoryAdapter.ts`) remap them to invalid English literals (`PHYSICAL_COUNT`, `DAMAGE`, `SCRAP`, `LOSS`, `CORRECTION`).
3. **Kardex view is bound to a stub returning `[]`:** `InventoryKardexView.tsx` calls `getStockMovements()`, which unconditionally returns `[]` in `src/services/inventoryService.ts`. `forge-backend` exposes `kardex(variantId: ID!, state: MoveState, ...)` with `runningBalance`, and `getVariantKardex` exists in `inventoryService.ts`, but the view never queries or maps real `StockMove` entries.

## EARS Requirements

### Ubiquitous

- **REQ-U-001** The system SHALL send GraphQL payloads from `forge-front` inventory services that conform to the `forge-backend` schema defined in `.brain/features/TICK-107/contract.md`.
- **REQ-U-002** The system SHALL transmit canonical `AdjustmentReason` enum values (`CONTEO_FISICO`, `ROTURA_MERMA`, `CADUCIDAD`, `CONSUMO_INTERNO`, `CORRECCION_SISTEMA`) without translating them to English literals in `applyStockAdjustment` and `serializeAdjustmentInput`.
- **REQ-U-003** The system SHALL map backend `StockMove` records (including `moveType`, `quantity`, `referenceDoc`, `createdAt`, `locationSrc`, `locationDst`, `valuations`, and `runningBalance`) into `StockMovement` rows for `InventoryKardexView.tsx`.

### Event-driven (When)

- **REQ-E-001** WHEN a user creates a `RECEIPT` operation from `OperationOrderDetailView.tsx`, the system SHALL resolve or allow selecting an active destination `StockLocation` belonging to the chosen destination warehouse and send `targetLocationId` in `createWarehouseOperation`.
- **REQ-E-002** WHEN a user creates a `DELIVERY` operation from `OperationOrderDetailView.tsx`, the system SHALL resolve or allow selecting an active source `StockLocation` belonging to the chosen source warehouse and send `sourceLocationId` in `createWarehouseOperation`.
- **REQ-E-003** WHEN a user creates an `INTERNAL_TRANSFER` operation from `OperationOrderDetailView.tsx`, the system SHALL resolve or allow selecting active `sourceLocationId` and `targetLocationId` locations and send both in `createWarehouseOperation`.
- **REQ-E-004** WHEN a warehouse operation is created from `OperationOrderDetailView.tsx` with a scheduled date (or when the user confirms/schedules a `DRAFT` operation), the system SHALL invoke `scheduleWarehouseOperation` so the operation transitions from `DRAFT` to a validatable state (`PENDING` or `WAITING`).
- **REQ-E-005** WHEN a user submits an inventory adjustment in `InventoryAdjustmentsView.tsx` with any of the five `AdjustmentReason` values, the system SHALL execute `createInventoryAdjustment` followed by `applyInventoryAdjustment` with the exact selected `AdjustmentReason` and reload the updated adjustments list and stock quantities.
- **REQ-E-006** WHEN `InventoryKardexView.tsx` loads or when the user changes the product filter (`selectedProductId`), the system SHALL query backend Kardex movements via `GET_KARDEX_QUERY` (`kardex`) for the relevant variant(s) and render all confirmed (`DONE`) movements in chronological/table order with accurate entry/exit quantities, running stock balance, unit cost, and valued balance.

### State-driven (While)

- **REQ-S-001** WHILE a warehouse operation is in `DRAFT` state on `OperationOrderDetailView.tsx`, the system SHALL prevent calling `validateWarehouseOperation` directly until the operation has been scheduled or marked ready, or provide an explicit scheduling action before validation.
- **REQ-S-002** WHILE `InventoryKardexView.tsx` is loading movements from `forge-backend`, the system SHALL display the loading state and SHALL NOT silently replace backend errors with an unflagged empty table without logging/surfacing the failure.

### Unwanted (If / Then)

- **REQ-N-001** IF the selected warehouse has no active non-frozen `StockLocation` when creating a warehouse operation, THEN the system SHALL block form submission and display a clear validation error message instead of sending an incomplete `createWarehouseOperation` mutation.
- **REQ-N-002** IF `createInventoryAdjustment` or `applyInventoryAdjustment` returns a GraphQL error, THEN the system SHALL keep the draft adjustment row editable, clear its saving state, and display the error message in the toast notification.
- **REQ-N-003** IF `GET_KARDEX_QUERY` fails for a variant or returns no valuations for a movement, THEN the system SHALL handle missing valuation fields safely (defaulting unit cost to `0`) without crashing the Kardex table render.

### Optional (Where)

- **REQ-O-001** WHERE a warehouse has multiple active internal locations, the system SHALL allow the user in `OperationOrderDetailView.tsx` to choose the specific location (defaulting to the warehouse's first active location).
- **REQ-O-002** WHERE `InventoryKardexView.tsx` has `selectedProductId === 'ALL'`, the system SHALL load and merge `DONE` Kardex movements across active physical product variants (ordered by `createdAt` descending) so recently recorded receipts and adjustments are immediately visible on page load.

## Acceptance criteria

- **AC-001** GIVEN an authenticated user on `/inventory/operations/receipts/create`, WHEN they select a supplier, warehouse (with an active location), product variant, and quantity of `5`, and save the receipt, THEN `createWarehouseOperation` succeeds with `targetLocationId` populated, the receipt is scheduled out of `DRAFT`, and validating it from `/inventory/operations/receipts/:id` transitions it to `COMPLETED` and increments physical and available stock by `+5`.
- **AC-002** GIVEN an authenticated user on `/inventory/adjustments` with a variant holding stock `N`, WHEN they create and apply an adjustment with reason `CONTEO_FISICO` (or any of the other 4 `AdjustmentReason` values) and counted quantity `N - 2`, THEN `createInventoryAdjustment` sends the exact Spanish enum literal, `applyInventoryAdjustment` succeeds, and physical and available stock decrease by `-2`.
- **AC-003** GIVEN the receipt (`+5`) and adjustment (`-2`) from AC-001 and AC-002 have been recorded in `forge-backend`, WHEN the user opens `/inventory/kardex`, THEN both `DONE` movements appear in the Kardex table with their reference documents, movement types (`PURCHASE_RECEIPT` for `INCOMING`, `ADJUSTMENT_OUT` for negative `ADJUSTMENT`), quantities (`+5` and `-2`), and resulting balances.
- **AC-004** GIVEN the live E2E suite in `sidecars/forge-front/tests/e2e/live/inventory-receipt-adjustment.spec.ts`, WHEN executed against a running `forge-backend` and `forge-front`, THEN the full UI workflow (receipt creation + validation, adjustment application, and Kardex table verification) passes without bypassing UI forms for those three steps.

## Out of scope

- Modifying backend inventory valuation formulas, BCV exchange-rate lookup, or negative-stock policy enforcement.
- Redesigning the visual layout of `OperationOrderDetailView.tsx`, `InventoryAdjustmentsView.tsx`, or `InventoryKardexView.tsx`.
- Adding server-side global pagination for Kardex in `forge-backend` unless explicitly selected during `/plan` as an optimization over per-variant `kardex(variantId)` aggregation.

## Assumptions

- Each warehouse used in operational flows has at least one active, non-frozen `StockLocation` returned by `GET_WAREHOUSES_QUERY` (`warehouses { locations { id code name completePath warehouseId isActive } }`).
- For the current catalog size in `forge-front` (capped at `take: 100` templates in `getInventoryTemplates`), aggregating `getVariantKardex` across active physical variants for the `"ALL"` view is sufficient without modifying `forge-backend` resolvers.

## Open questions

- None. (If server-side global Kardex pagination in `forge-backend` is preferred over per-variant aggregation in `forge-front`, this trade-off will be evaluated in `/plan`.)
