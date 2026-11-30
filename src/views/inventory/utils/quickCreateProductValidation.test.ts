import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  buildQuickCreatePayload,
  validateQuickCreate
} from './quickCreateProductValidation'

const valid = () => ({
  name: 'Producto E2E',
  sku: 'SKU-001',
  productType: 'storable' as const,
  categoryName: 'General',
  uomCode: 'un',
  standardCost: '10.50',
  basePrice: '20.00'
})

describe('validateQuickCreate', () => {
  it('accepts a valid form', () => {
    assert.deepEqual(validateQuickCreate(valid()), {})
  })

  it('rejects missing required fields', () => {
    const errors = validateQuickCreate({
      ...valid(),
      name: '',
      sku: '',
      categoryName: '',
      uomCode: ''
    })

    assert.equal(errors.name, 'El nombre del artículo es obligatorio')
    assert.equal(errors.sku, 'El SKU es obligatorio')
    assert.equal(errors.categoryName, 'Seleccione una categoría')
    assert.equal(errors.uomCode, 'Seleccione o cree una unidad de medida antes de guardar')
  })

  it('rejects invalid numeric cost/price', () => {
    const errors = validateQuickCreate({ ...valid(), standardCost: '-5', basePrice: 'abc' })

    assert.ok(errors.standardCost)
    assert.ok(errors.basePrice)
  })

  it('allows empty numeric fields as zero', () => {
    const errors = validateQuickCreate({ ...valid(), standardCost: '', basePrice: '' })

    assert.equal(errors.standardCost, undefined)
    assert.equal(errors.basePrice, undefined)
  })
})

describe('buildQuickCreatePayload', () => {
  it('builds a payload with a default variant', () => {
    const payload = buildQuickCreatePayload(valid())

    assert.equal(payload.name, 'Producto E2E')
    assert.equal(payload.defaultCode, 'SKU-001')
    assert.equal(payload.productType, 'storable')
    assert.equal(payload.standardCost, 10.5)
    assert.equal(payload.basePrice, 20)
    assert.equal(payload.variants.length, 1)
    assert.equal(payload.variants[0].sku, 'SKU-001')
    assert.equal(payload.variants[0].costPrice, 10.5)
  })
})
