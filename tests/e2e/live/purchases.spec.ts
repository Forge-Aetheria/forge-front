import { randomUUID } from 'node:crypto'

import { expect, test } from './helpers/fixtures'
import { liveGraphql } from './helpers/graphql'
import { recordOperation } from './helpers/coverage-store'
import { E2E_FIXTURES } from './helpers/fixtures-data'

const CREATE_PURCHASE_QUOTE = `
  mutation LiveCreatePurchaseQuote($input: CreatePurchaseQuoteInput!) {
    createPurchaseQuote(input: $input) { id code status supplierId totalUsd }
  }
`

const GET_PURCHASE_QUOTE = `
  query LiveGetPurchaseQuote($id: ID!) {
    purchaseQuote(id: $id) { id code status supplierId }
  }
`

test.describe('Live purchase quotes', () => {
  test('creates a purchase quote against the seeded supplier and renders its detail', { tag: ['@op'] }, async ({ page }) => {
    const now = Date.now()
    const validUntil = new Date(now + 7 * 24 * 60 * 60 * 1000).toISOString()
    const estimatedDelivery = new Date(now + 14 * 24 * 60 * 60 * 1000).toISOString()

    const created = await liveGraphql<{
      createPurchaseQuote: { id: string; code: string; status: string }
    }>(CREATE_PURCHASE_QUOTE, {
      input: {
        supplierId: E2E_FIXTURES.supplierPartnerId,
        paymentCondition: 'CASH',
        creditDays: 0,
        baseCurrency: 'USD',
        validUntil,
        estimatedDelivery,
        appliesVat: true,
        appliesIgtf: false,
        notes: `live-e2e-${now}`,
        registerImmediately: false,
        idempotencyKey: randomUUID(),
        lines: [
          {
            productId: E2E_FIXTURES.variantId,
            uom: 'UN',
            quantity: '2.0000',
            unitCost: '6.0000',
            discountPercent: '0.0000',
            vatRate: 'GENERAL_16'
          }
        ]
      }
    })

    recordOperation('CreatePurchaseQuote')
    const quoteId = created.createPurchaseQuote.id

    expect(quoteId).toBeTruthy()

    const fetched = await liveGraphql<{ purchaseQuote: { id: string; code: string } }>(GET_PURCHASE_QUOTE, {
      id: quoteId
    })

    recordOperation('GetPurchaseQuote')
    expect(fetched.purchaseQuote.id).toBe(quoteId)

    await page.goto(`/purchases/quotes/${quoteId}`, { waitUntil: 'domcontentloaded' })
    await expect(page.locator('body')).toBeVisible()
    await expect(page.getByText(E2E_FIXTURES.supplierLegalName, { exact: false }).first()).toBeVisible({
      timeout: 20_000
    })
  })
})
