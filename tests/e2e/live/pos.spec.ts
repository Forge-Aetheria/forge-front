import { randomUUID } from 'node:crypto'

import { expect, test } from './helpers/fixtures'
import { liveGraphql } from './helpers/graphql'
import { recordOperation } from './helpers/coverage-store'
import { E2E_FIXTURES } from './helpers/fixtures-data'

const OPEN_POS_SHIFT = `
  mutation LiveOpenPosShift($input: OpenPosShiftInput!) {
    openPosShift(input: $input) { id terminalId status exchangeRate }
  }
`

const GET_ACTIVE_POS_SHIFT = `
  query LiveGetActivePosShift($terminalId: ID!) {
    activePosShift(terminalId: $terminalId) { id terminalId status }
  }
`

const CLOSE_POS_SHIFT = `
  mutation LiveClosePosShift($input: ClosePosShiftInput!) {
    closePosShift(input: $input) { id status }
  }
`

test.describe('Live POS shift', () => {
  test('opens, reads and closes a shift on the seeded terminal', { tag: ['@op'] }, async ({ page }) => {
    const opened = await liveGraphql<{
      openPosShift: { id: string; terminalId: string; status: string }
    }>(OPEN_POS_SHIFT, {
      input: {
        terminalId: E2E_FIXTURES.posTerminalId,
        exchangeRate: '54.3200',
        initialBalanceUsd: '0.0000',
        initialBalanceVes: '0.0000'
      }
    })

    recordOperation('OpenPosShift')
    const shiftId = opened.openPosShift.id

    expect(shiftId).toBeTruthy()

    const active = await liveGraphql<{ activePosShift: { id: string; status: string } | null }>(GET_ACTIVE_POS_SHIFT, {
      terminalId: E2E_FIXTURES.posTerminalId
    })

    recordOperation('GetActivePosShift')
    expect(active.activePosShift?.id).toBe(shiftId)

    await page.goto('/pos/shifts', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('body')).toBeVisible()

    const closed = await liveGraphql<{ closePosShift: { id: string; status: string } }>(CLOSE_POS_SHIFT, {
      input: {
        shiftId,
        countedCashUsd: '0.0000',
        countedCashVes: '0.0000',
        idempotencyKey: randomUUID()
      }
    })

    recordOperation('ClosePosShift')
    expect(closed.closePosShift.id).toBe(shiftId)
  })
})
