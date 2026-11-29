/**
 * Mirror of the deterministic live E2E fixtures defined by the producer in
 * `sidecars/forge-backend/src/shared/e2e-live/e2e-live.constants.ts`.
 * Keep both in sync via `sidecars/forge-backend/.brain/features/TICK-084/contract.md`.
 */

export const E2E_TENANT = {
  id: '00000000-0000-4000-8000-000000000084',
  name: 'FORGE E2E Tenant',
  slug: 'forge-e2e'
} as const

export const E2E_ADMIN = {
  id: '00000000-0000-4000-8000-000000000085',
  email: 'e2e-admin@forge.test',
  password: 'e2e-Password-123',
  name: 'E2E Admin'
} as const

export const E2E_FIXTURES = {
  categoryId: '00000000-0000-4000-8000-000000000087',
  categoryName: 'E2E Category',
  templateId: '00000000-0000-4000-8000-000000000088',
  templateName: 'E2E Product',
  variantId: '00000000-0000-4000-8000-000000000089',
  variantSku: 'E2E-SKU-001',
  warehouseId: '00000000-0000-4000-8000-00000000008a',
  warehouseCode: 'E2E-WH',
  locationId: '00000000-0000-4000-8000-00000000008b',
  locationCode: 'E2E-LOC',
  customerPartnerId: '00000000-0000-4000-8000-00000000008c',
  customerDocNumber: 'J-90000001-0',
  customerLegalName: 'E2E Cliente C.A.',
  supplierPartnerId: '00000000-0000-4000-8000-00000000008d',
  supplierDocNumber: 'J-90000002-0',
  supplierLegalName: 'E2E Proveedor C.A.',
  posTerminalId: '00000000-0000-4000-8000-00000000008e',
  posTerminalCode: 'E2E-TERM',
  bcvRate: '54.32'
} as const
