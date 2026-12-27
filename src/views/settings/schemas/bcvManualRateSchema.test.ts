import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { bcvManualRateSchema } from './bcvManualRateSchema'

describe('bcvManualRateSchema (TICK-110)', () => {
  it('accepts valid positive rates with up to 4 decimals and a trimmed motivo', () => {
    const integerRate = bcvManualRateSchema.safeParse({
      manualRate: '50',
      motivo: 'Ajuste de cierre'
    })

    assert.equal(integerRate.success, true)

    const fourDecimals = bcvManualRateSchema.safeParse({
      manualRate: '64.1234',
      motivo: '  Caída temporal del portal BCV  '
    })

    assert.equal(fourDecimals.success, true)
  })

  it('rejects empty, zero, negative, non-numeric, and >4-decimal rates', () => {
    const invalidRates = ['', '   ', '0', '0.0000', '-10', '1e5', 'abc', '36.12345', '36..5']

    for (const rate of invalidRates) {
      const result = bcvManualRateSchema.safeParse({
        manualRate: rate,
        motivo: 'Ajuste válido'
      })

      assert.equal(result.success, false, `Expected "${rate}" to be rejected`)
    }
  })

  it('rejects empty, whitespace-only, or too-short motivo values', () => {
    for (const motivo of ['', '   ', 'ab']) {
      const result = bcvManualRateSchema.safeParse({
        manualRate: '64.50',
        motivo
      })

      assert.equal(result.success, false, `Expected motivo "${motivo}" to be rejected`)
    }
  })
})
