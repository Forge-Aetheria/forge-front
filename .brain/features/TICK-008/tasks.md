# Tasks: Allow inline product/variant creation when Receipts autocomplete has no options

- **Ticket**: .agents/tickets/backlog/TICK-008-forge-front-allow-inline-product-variant-creation-when-recei.md
- **Repository**: forge-front
- **Plan**: `.brain/features/TICK-008/plan.md`
- **Date**: 2026-11-30

## Conventions

- Each task is atomic and verifiable.
- `[P]` means it can run in parallel with other tasks in the same block.
- Always reference the exact file path to modify.
- Mark `[x]` only when the task is implemented and verified.

## Tasks

- [x] T001 `src/views/inventory/utils/quickCreateProductValidation.ts` Create a pure validator and payload builder (`validateQuickCreate` + `buildQuickCreatePayload`) mirroring `InventoryDetailView` rules (name/SKU/UoM/category required, numeric cost/price, default variant shape). Covers REQ-U-003, REQ-U-007, REQ-N-001, REQ-S-002.
- [x] T002 `src/views/inventory/utils/quickCreateProductValidation.test.ts` Add `tsx --test` cases for valid payload, missing name/SKU/UoM/category, invalid numbers, and the default-variant shape. Covers REQ-U-003, REQ-N-001, AC-003.
- [x] T003 `src/views/inventory/components/QuickCreateProductModal.tsx` Create the modal (name, SKU, product type, category via `getProductCategories`, UoM, standard cost, base price) with submit guard, error display and `createProductTemplate` call, returning the created template. Covers REQ-U-002, REQ-U-003, REQ-U-007, REQ-E-002, REQ-E-004, REQ-E-005, REQ-S-001, REQ-N-002, REQ-N-003, REQ-N-004, REQ-O-001, REQ-O-002.
- [x] T004 `src/views/inventory/OperationOrderDetailView.tsx` Wire the modal: track `quickCreateLineId`; render the modal; add the trigger (`noOptionsText` action + persistent action when `variantOptions` is empty); on success refresh `variantOptions` via `getInventoryTemplates(true)` and set the new variant on the target line, preserving other receipt state. Covers REQ-U-001, REQ-U-004, REQ-U-005, REQ-U-006, REQ-E-001, REQ-E-003, AC-001, AC-002, AC-004, AC-005.

## Dependencies

- T002 depends on T001.
- T003 depends on T001 (uses the validator).
- T004 depends on T003 (renders the modal).
- T002 may run in parallel with T003 (different files).

## Final verification

- [ ] Run `npx tsc --noEmit`.
- [ ] Run `npm run lint` on changed files.
- [ ] Run `npx tsx --test src/views/inventory/utils/quickCreateProductValidation.test.ts`.
- [ ] Confirm the create action appears for an empty catalog and for a no-match search (AC-001).
- [ ] Confirm the modal opens in-place and the receipt state (provider/reference/date/notes/lines) is preserved (AC-002).
- [ ] Confirm invalid submissions are blocked with validation messages (AC-003).
- [ ] Confirm a valid submission refreshes options and auto-selects the new variant (AC-004).
- [ ] Confirm cancel creates nothing and changes nothing (AC-005).
- [ ] Run `npm run e2e:mock` and confirm green (AC-006).
