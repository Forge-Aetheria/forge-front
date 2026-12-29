import assert from 'node:assert/strict'
import test from 'node:test'

import {
  createPhoneSchema,
  formatPhoneInput,
  internationalPhoneSchema,
  INTERNATIONAL_PHONE_ERROR,
  isPhoneUnchanged,
  normalizePhoneValue,
  parseVenezuelanPhone,
  phoneSchema,
  REQUIRED_PHONE_ERROR,
  validatePhoneValue,
  veMobilePhoneSchema,
  VE_MOBILE_PHONE_ERROR,
  VE_PHONE_CANONICAL_LENGTH,
  VE_PHONE_ERROR
} from './phone'

test('normalizes Venezuelan mobile and landline inputs to the canonical form', () => {
  const cases = [
    ['04121234567', '+58 412-1234567'],
    ['0412-1234567', '+58 412-1234567'],
    ['+58 412-1234567', '+58 412-1234567'],
    ['+584141234567', '+58 414-1234567'],
    ['0416 765 4321', '+58 416-7654321'],
    ['0424-0001122', '+58 424-0001122'],
    ['04261112233', '+58 426-1112233'],
    ['0212-2023111', '+58 212-2023111'],
    ['+58 286-9614420', '+58 286-9614420'],
    ['  +58 (0412) 123.4567  ', '+58 412-1234567'],
    ['584121234567', '+58 412-1234567'],
    ['5804121234567', '+58 412-1234567']
  ]

  for (const [raw, canonical] of cases) {
    assert.equal(parseVenezuelanPhone(raw), canonical)
    assert.equal(normalizePhoneValue(raw), canonical)
    assert.equal(phoneSchema.parse(raw), canonical)
    assert.equal(canonical.length, VE_PHONE_CANONICAL_LENGTH)
  }
})

test('rejects Venezuelan phones with letters, invalid prefixes, or incorrect digit counts', () => {
  for (const raw of [
    'hola mundo', '0412-123456a', '0415-1234567', '0412-123456', '0412-12345678',
    '+1 206 555 0199', '1234567', '+58 004121234567', '0412\t1234567'
  ]) {
    assert.deepEqual(validatePhoneValue(raw), { ok: false, error: VE_PHONE_ERROR })
    assert.equal(phoneSchema.safeParse(raw).error?.issues[0].message, VE_PHONE_ERROR)
  }
})

test('Pago Móvil accepts only Venezuelan mobiles', () => {
  assert.equal(veMobilePhoneSchema.parse('+58 0414-1234567'), '+58 414-1234567')

  for (const raw of ['0212-2023111', '+58 286-9614420', '0415-1234567']) {
    assert.deepEqual(validatePhoneValue(raw, { mode: 'VE_MOBILE' }), { ok: false, error: VE_MOBILE_PHONE_ERROR })
    assert.equal(veMobilePhoneSchema.safeParse(raw).error?.issues[0].message, VE_MOBILE_PHONE_ERROR)
  }
})

test('international validation preserves allowed punctuation and enforces the trimmed bounds', () => {
  for (const raw of ['+1 (206) 555-0199', '1234567', '1'.repeat(20)]) {
    assert.equal(internationalPhoneSchema.parse(`  ${raw}  `), raw)
  }

  for (const raw of ['hola mundo', '+1.206.555.0199', '123456', '1'.repeat(21), '１２３４５６７']) {
    assert.equal(internationalPhoneSchema.safeParse(raw).error?.issues[0].message, INTERNATIONAL_PHONE_ERROR)
  }
})

test('filters, caps and progressively formats input without rejecting partial numbers', () => {
  assert.equal(formatPhoneInput('abc04121234567xyz99'), '0412-1234567')
  assert.equal(formatPhoneInput('0412'), '0412')
  assert.equal(formatPhoneInput('04121'), '0412-1')
  assert.equal(formatPhoneInput('+5'), '+5')
  assert.equal(formatPhoneInput('+58 '), '+58')
  assert.equal(formatPhoneInput('+584121234567'), '+58 412-1234567')
  assert.equal(formatPhoneInput('+58 (0412) 1234567 ext. 99'), '+58 412-1234567')
  assert.equal(formatPhoneInput('584121234567', 'VE_MOBILE'), '+58 412-1234567')
  assert.equal(formatPhoneInput('  abc+1 (206) 555-0199xyz.', 'INTERNATIONAL'), '+1 (206) 555-0199')
  assert.equal(formatPhoneInput('abc1'.repeat(1000), 'INTERNATIONAL'), '1'.repeat(20))
  assert.equal(formatPhoneInput('x9'.repeat(1000)), '9999-9999999')
})

test('handles optional clears, required messages and trimmed comparison for legacy edits', () => {
  for (const empty of [undefined, '', '  ']) {
    assert.deepEqual(validatePhoneValue(empty), { ok: true, value: undefined })
    assert.equal(phoneSchema.parse(empty), undefined)
    assert.deepEqual(validatePhoneValue(empty, { required: true }), { ok: false, error: REQUIRED_PHONE_ERROR })
  }

  assert.equal(isPhoneUnchanged('legacy', '  legacy  '), true)
  assert.equal(isPhoneUnchanged('legacy', 'legacy changed'), false)
  assert.equal(isPhoneUnchanged('', undefined), false)

  const requiredMessage = 'Indique el teléfono principal.'
  const schema = createPhoneSchema({ required: true, initialValue: 'hola mundo', requiredMessage })

  assert.equal(schema.parse('  hola mundo '), 'hola mundo')
  assert.equal(schema.parse('0412-1234567'), '+58 412-1234567')
  assert.equal(schema.safeParse('0412-123').error?.issues[0].message, VE_PHONE_ERROR)
  assert.equal(schema.safeParse(' ').error?.issues[0].message, requiredMessage)
})
