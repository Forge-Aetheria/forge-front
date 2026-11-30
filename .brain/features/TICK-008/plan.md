# Technical Plan: Allow inline product/variant creation when Receipts autocomplete has no options

- **Ticket**: .agents/tickets/backlog/TICK-008-forge-front-allow-inline-product-variant-creation-when-recei.md
- **Repository**: forge-front
- **Domain**: forge-front
- **Spec**: `.brain/features/TICK-008/spec.md`
- **Date**: 2026-11-30

## Summary

Add an inline "create product" path to the receipt line's `PRODUCTO / VARIANTE` autocomplete in
`OperationOrderDetailView.tsx`. A small quick-create modal (validation parity with
`InventoryDetailView`) creates a product template with its default variant via the existing
`createProductTemplate`, refreshes `variantOptions`, and auto-selects the new variant on the originating
draft line without leaving the page or losing receipt state.

Requirement coverage:

- `REQ-U-001/002` → `noOptionsText` action + persistent action when the list is empty; modal opens
  in-place.
- `REQ-U-003` → quick-create validation helper mirroring `InventoryDetailView` rules.
- `REQ-U-004` → `invalidateTemplatesCache()` (inside `createProductTemplate`) + forced
  `getInventoryTemplates(true)` refresh.
- `REQ-U-005` → auto-select the created variant on the originating `DraftLine`.
- `REQ-U-006` → modal is independent; only the target line is updated.
- `REQ-U-007` → reuse `createProductTemplate` (no new mutation).
- `REQ-E-001..005` → trigger, submit, refresh/select, error retention, cancel.
- `REQ-S-001/002` → submitting guard; line-scoped targeting.
- `REQ-N-001..004` → validation blocks, no state loss, surface backend errors, cancel no-op.
- `REQ-O-001/002` → optional prefill from search; default variant consistent.

## Technical context

- **Stack**: Next.js App Router + TypeScript, MUI (`CustomAutocomplete` wraps MUI Autocomplete).
- **Component**: `src/views/inventory/OperationOrderDetailView.tsx` holds `variantOptions`
  (`VariantOption[]`), `lines` (`DraftLine[]` with `variantOption`/`cantidad`), `handleAddLine`, and a
  `fetchCatalog` effect built from `getWarehouses()` + `getInventoryTemplates()`.
- **Services**: `src/services/inventoryService.ts` exposes `createProductTemplate(payload)`
  (full `ProductTemplate` payload incl. `variants[]`), `invalidateTemplatesCache()`, and
  `getInventoryTemplates(forceRefresh?)`; categories via `getProductCategories()`.
- **Canonical validation**: `InventoryDetailView.handleSaveChanges` requires `name`, `defaultCode`,
  `uomCode`, category, and numeric cost/price; it builds a default variant when none is provided.
- **Persistence**: backend GraphQL via the existing mutation; no new contract.
- **Tests**: no React unit runner in repo; unit-testable pure helpers use `node:test` + `tsx`
  (e.g. `dateFormatter.test.ts`); E2E via Playwright (`e2e:mock`, `e2e:live`).
- **Constraints**: no backend changes; reuse existing services; preserve receipt form state.

## Architecture decisions

- **ADR-001: Extract a reusable `QuickCreateProductModal` component.** Rationale: keeps the receipt view
  readable, reusable from other screens later, and isolates form state from the receipt. Rejected
  alternative: inline JSX inside the already-large `OperationOrderDetailView`.
- **ADR-002: Discoverability via both `noOptionsText` action and a persistent action when the list is
  empty.** Rationale: `noOptionsText` only appears when the dropdown is open; an empty catalog needs a
  visible entry point without opening the autocomplete. Rejected alternative: only `noOptionsText`
  (hidden affordance for empty catalogs).
- **ADR-003: Reuse `createProductTemplate` with a default variant.** Rationale: matches the canonical
  create flow and avoids new backend mutations. Rejected alternative: new quick-create mutation or
  ad-hoc API (contract drift).
- **ADR-004: Extract the validation rules into a pure helper shared with the modal (and unit-tested).**
  Rationale: guarantees parity and is testable without a React runner. Rejected alternative: copying
  validation inline (drift risk).
- **ADR-005: After creation, refresh options with `getInventoryTemplates(true)` and match the created
  variant by id/SKU.** Rationale: ensures the dropdown includes the new item even if cache invalidation
  races; deterministic selection. Rejected alternative: rely only on the created payload without
  refreshing (list could be stale for other lines).

## Changes by layer

| Layer | File or module | Change |
| --- | --- | --- |
| Utility (validation) | `src/views/inventory/utils/quickCreateProductValidation.ts` (new, or `src/utils/`) | Pure validator + payload builder for the quick-create form with rules mirroring `InventoryDetailView` (name/SKU/UoM/category required, numeric costs). |
| Utility tests | `src/views/inventory/utils/quickCreateProductValidation.test.ts` (new) | `node:test`/`tsx` cases: valid payload, missing name/SKU/uom/category, invalid numbers, default variant shape. |
| Component (modal) | `src/views/inventory/components/QuickCreateProductModal.tsx` (new) | Dialog with name, SKU, product type, category (`getProductCategories`), UoM, standard cost, base price; submit guard; error display; calls `createProductTemplate`; returns the created template/variant. |
| Receipt view | `src/views/inventory/OperationOrderDetailView.tsx` | Track `quickCreateLineId`; render the modal; add trigger (`noOptionsText` action + persistent action when empty); on success refresh `variantOptions` (`getInventoryTemplates(true)`) and set the new variant on the target line; keep other state untouched. |
| Autocomplete | `src/@core/components/mui/Autocomplete.tsx` | No change (MUI `noOptionsText`/slots already supported); use props from the caller. |
| Services | `src/services/inventoryService.ts` | No change; `createProductTemplate` already invalidates cache. |
| Product/backend | `src/**` (others), backend | No changes. |

## Cross-sidecar integration

No `contract.md` and no backend changes. The quick-create reuses the existing `createProductTemplate`
GraphQL mutation/contract; no provider change is required.

## Testing strategy

- **Unit**: `npx tsx --test src/views/inventory/utils/quickCreateProductValidation.test.ts` for the
  validation/payload builder (required fields, numeric rules, default variant).
- **Static**: `npx tsc --noEmit`, `npm run lint` on changed files.
- **E2E/manual**: in the receipt create flow with an empty catalog (mock or live), confirm the create
  action is visible, the modal opens without navigation, invalid submissions are blocked, a valid
  submission refreshes options and auto-selects the new variant while preserving provider/reference/
  date/notes/other lines, and cancel changes nothing.
- **Regression**: `npm run e2e:mock` stays green; existing receipt create flow unaffected when options
  exist.

## Risks and mitigation

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Default variant not created/returned | Auto-select has nothing to pick | Build the default variant like `InventoryDetailView`; match by id/SKU after refresh. |
| Validation drift vs canonical flow | Inconsistent product data | Shared pure validator mirroring `InventoryDetailView`; unit tests. |
| Cache staleness hides the new product | User can't select it | `invalidateTemplatesCache()` + `getInventoryTemplates(true)` refresh. |
| Losing receipt state on modal open/close | User data loss | Modal is independent; only the target `DraftLine` is updated on success. |
| Duplicate SKU backend error | Silent failure | Keep modal open, surface the error, preserve inputs. |
| Large receipt view complexity | Maintainability | Extract modal + validation helper components. |
| Category resolution mismatch | Creation fails | Use `getProductCategories()` options and `createProductTemplate`'s category resolution. |
