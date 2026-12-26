# Tasks: Align inventory UI flows for receipts, stock adjustments, and kardex with backend GraphQL contracts

- **Ticket**: .agents/tickets/backlog/TICK-107-inventory-ui-receipts-adjustments-kardex-contract.md
- **Repository**: forge-front
- **Plan**: `.brain/features/TICK-107/plan.md`
- **Date**: 2026-12-24

## Conventions

- Each task is atomic and verifiable.
- `[P]` means it can run in parallel with other tasks in the same block.
- Always reference the exact file path to modify.
- Mark `[x]` only when the task is implemented and verified.

## Tasks

- [x] T001 [P] `src/graphql/inventory.gql.ts` Add `SCHEDULE_WAREHOUSE_OPERATION_MUTATION`, include `sourceLocationId` and `targetLocationId` in `GET_WAREHOUSE_OPERATIONS_QUERY`, `GET_WAREHOUSE_OPERATION_QUERY`, and `CREATE_WAREHOUSE_OPERATION_MUTATION`, and include `runningBalance { quantity valueUsd valueVes asOf }` in `GET_KARDEX_QUERY` (`REQ-U-001`, `REQ-U-003`, `REQ-E-004`).
- [x] T002 [P] `src/types/inventoryDto.ts` Extend `GqlStockMove` with `'LANDED_COST'` in `moveType` and optional `runningBalance` (`quantity`, `valueUsd`, `valueVes`, `asOf`) (`REQ-U-003`, `REQ-N-003`).
- [x] T003 [P] `src/services/adapters/inventoryAdapter.ts` Update `serializeAdjustmentInput` so `reason` accepts canonical `AdjustmentReason` literals (`CONTEO_FISICO`, `ROTURA_MERMA`, `CADUCIDAD`, `CONSUMO_INTERNO`, `CORRECCION_SISTEMA`) and add `mapGqlStockMoveToFrontend` with safe valuation/runningBalance defaults (`REQ-U-002`, `REQ-U-003`, `REQ-N-003`).
- [x] T004 `src/services/inventory/operationOrdersService.ts` Accept and send `sourceLocationId` (`ubicacion_origen_id`) and `targetLocationId` (`ubicacion_destino_id`) in `createWarehouseOperationOrder`, invoke `SCHEDULE_WAREHOUSE_OPERATION_MUTATION` after creation when `fecha_programada` is provided, and export `scheduleWarehouseOperationOrder` (`REQ-U-001`, `REQ-E-001`, `REQ-E-002`, `REQ-E-003`, `REQ-E-004`).
- [x] T005 `src/services/inventoryService.ts` Remove English enum remapping in `applyStockAdjustment` (passing `input.motivo` directly), update `getVariantKardex` to support `state: 'DONE'`, and replace the `getStockMovements` stub with real `GET_KARDEX_QUERY` lookups across selected or active physical variants using bounded concurrency and `mapGqlStockMoveToFrontend` (`REQ-U-002`, `REQ-U-003`, `REQ-E-005`, `REQ-E-006`, `REQ-O-002`).
- [x] T006 `src/views/inventory/OperationOrderDetailView.tsx` Track and select active `sourceLocationId` / `targetLocationId` from the chosen warehouse's locations (defaulting to the first active location and allowing selection when multiple exist), validate active location presence before submit, pass location IDs to `createWarehouseOperationOrder`, and schedule `DRAFT` orders before validation (`REQ-E-001`, `REQ-E-002`, `REQ-E-003`, `REQ-E-004`, `REQ-S-001`, `REQ-N-001`, `REQ-O-001`).
- [x] T007 [P] `src/views/inventory/InventoryKardexView.tsx` Reload movements from `getStockMovements` on mount, product filter change, and post-adjustment refresh, preserving loading state and surfacing backend errors cleanly without crashing on missing valuations (`REQ-E-006`, `REQ-S-002`, `REQ-N-003`, `REQ-O-002`).
- [x] T008 `src/views/inventory/InventoryAdjustmentsView.tsx` Verify error handling preserves editable draft rows and clears saving state on GraphQL errors across all five `AdjustmentReason` values (`REQ-E-005`, `REQ-N-002`).
- [x] T009 `tests/e2e/live/inventory-receipt-adjustment.spec.ts` Update live E2E test (and coverage allowlists if needed) to execute receipt creation + validation, stock adjustment application, and `/inventory/kardex` movement verification through the UI (`AC-001`, `AC-002`, `AC-003`, `AC-004`).

## Dependencies

- T003 depends on T002.
- T004 depends on T001.
- T005 depends on T001, T002, T003.
- T006 depends on T004.
- T007 depends on T005.
- T008 depends on T005.
- T009 depends on T006, T007, T008.

## Final verification

- [ ] Run `npx tsc --noEmit` and `npm run lint` in `sidecars/forge-front`.
- [ ] Run `npm run e2e:mock` in `sidecars/forge-front` to verify no regressions.
- [ ] Run `npm run e2e:live -- tests/e2e/live/inventory-receipt-adjustment.spec.ts` against running `forge-backend` + `forge-front` and verify `AC-001` through `AC-004`.
- [ ] Confirm there is no scope drift via `/analyze`.
