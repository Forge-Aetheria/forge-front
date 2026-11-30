# EARS Specification: Allow inline product/variant creation when Receipts autocomplete has no options

- **Ticket**: .agents/tickets/backlog/TICK-008-forge-front-allow-inline-product-variant-creation-when-recei.md
- **Repository**: forge-front
- **Domain**: forge-front
- **Date**: 2026-11-30
- **Format**: EARS (Easy Approach to Requirements Syntax)
- **Status**: Draft

## Context

In `src/views/inventory/OperationOrderDetailView.tsx` the `PRODUCTO / VARIANTE` cell uses
`<CustomAutocomplete options={variantOptions} … />`. `variantOptions` is built from
`getInventoryTemplates()`; if the catalog is empty or a search matches nothing, the autocomplete shows
"No options" and the user has no in-context way to create a product. Leaving
`/inventory/operations/receipts/create` to do so loses the unsaved receipt (provider, reference,
scheduled date, notes, other lines).

Verified evidence:

- `OperationOrderDetailView.tsx`: `variantOptions` state (line ~76) built in `fetchCatalog` from
  `getInventoryTemplates()` (line ~134); the autocomplete cell is at ~728-740; `DraftLine` holds
  `variantOption` and `cantidad`.
- `src/@core/components/mui/Autocomplete.tsx` is a thin MUI wrapper and supports `noOptionsText` and
  custom slots/renderers.
- `src/services/inventoryService.ts` exposes `createProductTemplate(payload)` (requires a full
  `ProductTemplate` payload incl. `name`, `defaultCode`, `productType`, `categoryName`, `uomCode`,
  costs and a `variants` array) and `invalidateTemplatesCache()`; `getInventoryTemplates()` caches.
- `src/views/inventory/InventoryDetailView.tsx` is the canonical create flow: validates `name` and
  `defaultCode`, and builds the payload with a default variant when none are specified
  (`handleSaveChanges`, ~363-466).
- The operation create flow already keeps a list of `DraftLine`s; the new product should attach to the
  line where creation was triggered.

Goal: allow creating a product/variant inline from the receipt line autocomplete without navigating
away, with validation parity, cache refresh, auto-selection and preserved receipt state.

## EARS Requirements

### Ubiquitous

- **REQ-U-001** The product/variant selector in the receipt create flow SHALL expose a create action
  when the option list is empty or the current search yields no matches.
- **REQ-U-002** Activating the create action SHALL open a quick-create product modal/drawer within
  `OperationOrderDetailView` without navigating away from the receipt create page.
- **REQ-U-003** The quick-create form SHALL enforce the same required fields and validations as the
  canonical inventory create flow (`InventoryDetailView`), at minimum: product name and SKU/default
  code required, product type, category and UoM required, and valid numeric cost/price.
- **REQ-U-004** On successful creation the system SHALL invalidate the inventory templates cache and
  refresh `variantOptions` from `getInventoryTemplates()`.
- **REQ-U-005** On successful creation the system SHALL auto-select the newly created variant on the
  draft line that triggered the action.
- **REQ-U-006** The system SHALL preserve all existing receipt form state (provider, reference,
  scheduled date, notes, header and other lines) across open, success and cancel of the modal.
- **REQ-U-007** The system SHALL use the existing `createProductTemplate` service; it SHALL NOT add a
  new backend mutation/contract.

### Event-driven (When)

- **REQ-E-001** WHEN the autocomplete has no options (empty catalog) or the search yields no matches,
  the system SHALL render a visible create action (e.g. `"+ Crear nuevo producto"`).
- **REQ-E-002** WHEN the user activates the create action for a draft line, the system SHALL open the
  quick-create modal for that line.
- **REQ-E-003** WHEN the user submits valid data, the system SHALL create the product (with a default
  variant, consistent with the canonical flow), close the modal, refresh options, and auto-select the
  new variant on the originating line.
- **REQ-E-004** WHEN creation fails (validation or backend error, e.g. duplicate SKU), the system
  SHALL keep the modal open, show the error and preserve the entered values.
- **REQ-E-005** WHEN the user cancels/closes the modal, the system SHALL close it and keep the receipt
  state unchanged.

### State-driven (While)

- **REQ-S-001** WHILE a creation request is in flight, the system SHALL disable the submit action to
  prevent duplicate creation.
- **REQ-S-002** WHILE the modal is open, the system SHALL target the specific draft line that
  triggered it, leaving other lines unmodified.

### Unwanted (If / Then)

- **REQ-N-001** IF required fields are missing or invalid, THEN the system SHALL block submission and
  show field-level validation messages.
- **REQ-N-002** IF creation fails, THEN the system SHALL NOT close the modal or reset the receipt
  form state.
- **REQ-N-003** IF the backend rejects the product (e.g. duplicate SKU), THEN the system SHALL surface
  the error without losing the user's input.
- **REQ-N-004** IF the user cancels the modal, THEN no product SHALL be created and no receipt field
  SHALL change.

### Optional (Where)

- **REQ-O-001** WHERE the autocomplete has an active search term, the system MAY prefill the product
  name/SKU from that term in the quick-create form.
- **REQ-O-002** WHERE the canonical flow supports multiple variants, the quick-create flow SHALL create
  the default variant consistently and MAY be extended later to a full variant matrix.

## Acceptance criteria

- **AC-001** GIVEN an empty catalog or a search with no matches, WHEN the receipt line autocomplete
  renders, THEN a create action is visible and reachable.
- **AC-002** GIVEN the user triggers the create action, WHEN the modal opens, THEN the receipt form
  state is intact and no navigation occurs.
- **AC-003** GIVEN the quick-create form, WHEN required fields are missing, THEN submission is blocked
  with validation messages matching the canonical flow.
- **AC-004** GIVEN a valid quick-create submission, WHEN it succeeds, THEN `variantOptions` refresh,
  the new variant is auto-selected on the originating line, and other receipt data is preserved.
- **AC-005** GIVEN the modal is open, WHEN the user cancels, THEN no product is created and the receipt
  state is unchanged.
- **AC-006** GIVEN the change, WHEN `e2e:mock` and the existing inventory flows run, THEN they remain
  green.

## Out of scope

- Backend/GraphQL contract changes; the existing `createProductTemplate` is reused.
- A full product/variant matrix editor inside the modal (default variant only for now).
- Changes to the canonical `InventoryDetailView` flow (only reused for validation parity).

## Assumptions

- `createProductTemplate` can create a template with a default variant from a minimal payload
  (name, defaultCode, productType, categoryName, uomCode, costs, one default variant), matching
  `InventoryDetailView`.
- `invalidateTemplatesCache()` + `getInventoryTemplates()` provide a deterministic refresh.
- The receipt page owns its form state locally, so opening a modal does not reset it.

## Open questions

- Minimal required field set for the quick-create modal: reuse the full canonical form or a reduced
  subset (name, SKU, type, category, UoM, cost, price)?
- Trigger placement: `noOptionsText` inline action versus a persistent footer/row button.
- Should quick-create support more than the default variant now, or defer to a later ticket?
