import { expect, test } from './helpers/fixtures'
import { liveGraphql } from './helpers/graphql'
import { recordOperation, recordView } from './helpers/coverage-store'
import { E2E_FIXTURES } from './helpers/fixtures-data'

const CREATE_SALES_QUOTE = `
  mutation LiveCreateSalesQuote($input: CreateSalesQuoteInput!) {
    createSalesQuote(input: $input) { id number status customerId total }
  }
`

const GET_SALES_QUOTE = `
  query LiveGetSalesQuote($id: ID!) {
    salesQuote(id: $id) { id number status customerId total }
  }
`

const GET_SALES_QUOTES = `
  query LiveGetSalesQuotes {
    salesQuotes(take: 5) { id number status }
  }
`

const GET_VARIANTS = `
  query LiveGetVariants {
    variants(take: 5) { id sku }
  }
`

test.describe('Live sales quotes', () => {
  test('creates a quote against the seeded customer and renders its detail', { tag: ['@op'] }, async ({ page }) => {
    const validUntil = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()

    const created = await liveGraphql<{
      createSalesQuote: { id: string; number: number; status: string; total: string }
    }>(CREATE_SALES_QUOTE, {
      input: {
        customerId: E2E_FIXTURES.customerPartnerId,
        validUntil,
        notes: `live-e2e-${Date.now()}`,
        lines: [
          {
            variantId: E2E_FIXTURES.variantId,
            quantity: '2.0000',
            unitPrice: '12.0000'
          }
        ]
      }
    })

    recordOperation('CreateSalesQuote')
    const quoteId = created.createSalesQuote.id

    expect(quoteId).toBeTruthy()

    const fetched = await liveGraphql<{ salesQuote: { id: string; status: string } }>(GET_SALES_QUOTE, { id: quoteId })

    recordOperation('GetSalesQuote')
    expect(fetched.salesQuote.id).toBe(quoteId)

    const list = await liveGraphql<{ salesQuotes: Array<{ id: string }> }>(GET_SALES_QUOTES)

    recordOperation('GetSalesQuotes')
    expect(list.salesQuotes.length).toBeGreaterThan(0)

    const variants = await liveGraphql<{ variants: Array<{ id: string; sku: string }> }>(GET_VARIANTS)

    recordOperation('GetVariants')
    expect(variants.variants.length).toBeGreaterThan(0)

    const assertQuoteViewRenders = async (path: string, manifestPath: string) => {
      await page.goto(path, { waitUntil: 'domcontentloaded' })

      await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {
        // Pages with polling may never reach networkidle; the checks below
        // still validate the rendered result.
      })

      expect(new URL(page.url()).pathname).toBe(path)
      await expect(page.locator('body')).toBeVisible()

      const bodyText = await page.locator('body').innerText().catch(() => '')

      expect(bodyText).not.toMatch(/Application error|Unhandled Runtime Error/i)
      expect(bodyText).toContain(String(created.createSalesQuote.number))

      recordView(manifestPath)
    }

    await assertQuoteViewRenders('/sales/quotes', '/sales/quotes')
    await assertQuoteViewRenders(`/sales/quotes/${quoteId}`, '/sales/quotes/:id')
    await assertQuoteViewRenders(`/sales/quotes/${quoteId}/edit`, '/sales/quotes/:id/edit')
  })
})
