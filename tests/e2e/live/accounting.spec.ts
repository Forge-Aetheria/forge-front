import { expect, test } from './helpers/fixtures'
import { liveGraphql } from './helpers/graphql'
import { recordOperation } from './helpers/coverage-store'

const UPSERT_EXCHANGE_RATE = `
  mutation LiveUpsertExchangeRate($input: ExchangeRateInput!) {
    upsertExchangeRate(input: $input) { id rate source effectiveDate }
  }
`

const GET_ACTIVE_BCV_RATE = `
  query LiveGetActiveBcvRate {
    activeBcvRate { rate source }
  }
`

const GET_ACCOUNTS = `
  query LiveGetAccounts {
    accounts(take: 5) { id code name }
  }
`

test.describe('Live accounting', () => {
  test('upserts a rate, reads the chart of accounts and renders the PUC', { tag: ['@op'] }, async ({ page }) => {
    const created = await liveGraphql<{ upsertExchangeRate: { id: string; rate: string } }>(UPSERT_EXCHANGE_RATE, {
      input: {
        effectiveDate: new Date().toISOString(),
        rate: '55.0000',
        source: 'BCV'
      }
    })

    recordOperation('UpsertExchangeRate')
    expect(created.upsertExchangeRate.id).toBeTruthy()

    const active = await liveGraphql<{ activeBcvRate: { rate: string; source: string } | null }>(GET_ACTIVE_BCV_RATE)

    recordOperation('GetActiveBcvRate')
    expect(active.activeBcvRate).not.toBeNull()

    const accounts = await liveGraphql<{ accounts: Array<{ id: string; code: string; name: string }> }>(GET_ACCOUNTS)

    recordOperation('GetAccounts')
    expect(accounts.accounts.length).toBeGreaterThan(0)

    await page.goto('/accounting/chart-of-accounts', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('body')).toBeVisible()
    await expect(page.getByText(accounts.accounts[0].code, { exact: false }).first()).toBeVisible({
      timeout: 20_000
    })
  })
})
