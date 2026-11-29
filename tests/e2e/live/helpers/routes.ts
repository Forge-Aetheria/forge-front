import { E2E_FIXTURES } from './fixtures-data'

/**
 * Maps dynamic view patterns from `views.manifest.json` to concrete URLs using
 * the deterministic fixtures from the producer contract (TICK-084).
 */
export const DYNAMIC_ROUTE_FIXTURES: Record<string, string> = {
  '/contacts/:id': `/contacts/${E2E_FIXTURES.customerPartnerId}`,
  '/inventory/products/:id': `/inventory/products/${E2E_FIXTURES.templateId}`
}

export function resolveRoute(manifestPath: string): string | null {
  if (!manifestPath.includes(':')) return manifestPath

  return DYNAMIC_ROUTE_FIXTURES[manifestPath] ?? null
}
