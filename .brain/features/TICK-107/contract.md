# Integration Contract: Align inventory UI flows for receipts, stock adjustments, and kardex with backend GraphQL contracts

- **Ticket**: .agents/tickets/backlog/TICK-107-inventory-ui-receipts-adjustments-kardex-contract.md
- **Base repository**: forge-front
- **Domain**: shared
- **Date**: 2026-12-24
- **Status**: Draft

## Cross-sidecar scope

- **Producer**: `forge-backend` (`src/modules/inventory/`)
- **Consumers**: `forge-front` (`src/graphql/inventory.gql.ts`, `src/services/inventoryService.ts`, `src/services/inventory/operationOrdersService.ts`, `src/services/adapters/inventoryAdapter.ts`, `src/views/inventory/`)

## Data or API contract

| Operation | Type | Input | Output | Notes |
| --- | --- | --- | --- | --- |
| `createWarehouseOperation` | GraphQL Mutation | `CreateWarehouseOperationInput` (`idempotencyKey`, `type`, `sourceWarehouseId?`, `sourceLocationId?`, `targetWarehouseId?`, `targetLocationId?`, `thirdPartyName?`, `sourceDocument?`, `scheduledAt?`, `responsible?`, `notes?`, `lines: [{ variantId, demandQty, unitCostUsd? }]`) | `WarehouseOperation` (`status: DRAFT`, `lines[]`) | `RECEIPT` requires `targetLocationId`; `DELIVERY` requires `sourceLocationId`; `INTERNAL_TRANSFER` requires both `sourceLocationId` and `targetLocationId`. |
| `scheduleWarehouseOperation` | GraphQL Mutation | `id: ID!`, `scheduledAt: DateTime!` | `WarehouseOperation` (`status: PENDING \| WAITING`) | Required transition from `DRAFT` before `validateWarehouseOperation` is allowed. |
| `markWarehouseOperationReady` | GraphQL Mutation | `id: ID!` | `WarehouseOperation` (`status: READY`) | Optional transition from `PENDING \| WAITING \| LATE` to `READY`. |
| `validateWarehouseOperation` | GraphQL Mutation | `ValidateWarehouseOperationInput` (`operationId`, `idempotencyKey`, `lines: [{ lineId, processedQty }]`) | `WarehouseOperation` (`status: COMPLETED \| <current>`, `effectiveAt`) | Rejects `DRAFT` with `OPERATION_NOT_VALIDATABLE`; rejects over-receipt with `OVER_RECEIPT`. |
| `createInventoryAdjustment` | GraphQL Mutation | `CreateInventoryAdjustmentInput` (`locationId`, `reason: AdjustmentReason`, `auditType?`, `idempotencyKey`, `lines: [{ variantId, countedQty }]`) | `InventoryAudit` (`adjustmentState: DRAFT`) | `AdjustmentReason` enum values are strictly `CONTEO_FISICO`, `ROTURA_MERMA`, `CADUCIDAD`, `CONSUMO_INTERNO`, `CORRECCION_SISTEMA`. |
| `applyInventoryAdjustment` | GraphQL Mutation | `id: ID!`, `idempotencyKey: String!` | `InventoryAudit` (`adjustmentState: APPLIED`) | Creates signed `StockMove` (`moveType: ADJUSTMENT`) and updates `StockQuant` atomically. |
| `kardex` | GraphQL Query | `variantId: ID!`, `state?: MoveState`, `take?: Int`, `skip?: Int`, `orderBy?: [StockMoveOrderByWithRelationInput!]` | `[StockMove!]` (including `valuations[]`, `locationSrc`, `locationDst`, `runningBalance { quantity, valueUsd, valueVes, asOf }`) | Existing backend query is scoped per `variantId`. Consumer must query per variant (selected product variants or active catalog variants) unless an additive global query is introduced in `forge-backend`. |

## Errors and validations

- **ERR-001**: `LOCATION_NOT_FOUND` — Returned by `createWarehouseOperation` when `targetLocationId` (for `RECEIPT`/`INTERNAL_TRANSFER`) or `sourceLocationId` (for `DELIVERY`/`INTERNAL_TRANSFER`) is missing or does not exist.
- **ERR-002**: `LOCATION_INACTIVE` — Returned by `createWarehouseOperation` when the selected source or target location is inactive or frozen.
- **ERR-003**: `OPERATION_NOT_VALIDATABLE` — Returned by `validateWarehouseOperation` when the operation is still in `DRAFT` (or already closed) or when `processedQty <= 0`.
- **ERR-004**: `OVER_RECEIPT` — Returned by `validateWarehouseOperation` when `processedQty` exceeds remaining `demandQty - processedQty`; stock and Kardex remain unchanged.
- **ERR-005**: `GRAPHQL_VALIDATION_FAILED` / `BAD_USER_INPUT` — Returned by `createInventoryAdjustment` when `reason` is not one of the 5 `AdjustmentReason` enum literals (`CONTEO_FISICO`, `ROTURA_MERMA`, `CADUCIDAD`, `CONSUMO_INTERNO`, `CORRECCION_SISTEMA`).

## Compatibility and versioning

- **Version**: Existing `forge-backend` GraphQL schema (`BE-INV-04`), no breaking schema changes required.
- **Change strategy**: Consumer alignment in `forge-front` to match existing `forge-backend` GraphQL schema. Any optional global Kardex query in `forge-backend` would be strictly additive.
- **Backward compatibility**: Yes. Existing backend resolvers, mutations, and live E2E fixtures remain fully backward-compatible.

## Integration sequence

1. Verify `forge-backend` schema exposes `createWarehouseOperation`, `scheduleWarehouseOperation`, `validateWarehouseOperation`, `createInventoryAdjustment`, `applyInventoryAdjustment`, and `kardex` (including `runningBalance`) with no changes required unless a global Kardex query is chosen in `/plan`.
2. Update `forge-front` GraphQL documents, adapters, services, and UI views (`OperationOrderDetailView`, `InventoryAdjustmentsView`, `InventoryKardexView`) to comply with the contract above.
3. Run live E2E verification (`tests/e2e/live/inventory-receipt-adjustment.spec.ts` and UI flow coverage) against `forge-backend` to confirm receipt creation/validation, adjustment application, and Kardex visibility end-to-end.
