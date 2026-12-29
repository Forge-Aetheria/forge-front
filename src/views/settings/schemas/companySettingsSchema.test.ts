import assert from 'node:assert/strict'
import test from 'node:test'

import { REQUIRED_PHONE_ERROR, VE_PHONE_ERROR } from '@/utils/phone'
import { computeRifCheckDigit } from '@/utils/rif'

import { createCompanySettingsSchema } from './companySettingsSchema'

const schema = createCompanySettingsSchema()

const company = {
  razonSocial: '  Distribuidora Global C.A. ',
  nombreComercial: ' Forge Global ',
  rif: ' j-29889183-1 ',
  direccionFiscal: ' Av. Principal, Caracas ',
  telefonoCorporativo: ' 0412-1234567 ',
  emailFacturacion: ' Facturacion@empresa.com ',
  monedaBase: 'USD',
  logoUrl: 'data:image/png;base64,AAAA'
}

test('outputs exactly the eight company settings fields with trimmed and normalized values', () => {
  assert.deepEqual(schema.parse({ ...company, ignored: 'extra' }), {
    razonSocial: 'Distribuidora Global C.A.',
    nombreComercial: 'Forge Global',
    rif: 'J-29889183-1',
    direccionFiscal: 'Av. Principal, Caracas',
    telefonoCorporativo: '+58 412-1234567',
    emailFacturacion: 'Facturacion@empresa.com',
    monedaBase: 'USD',
    logoUrl: company.logoUrl
  })
  assert.equal(schema.parse({ ...company, logoUrl: undefined }).logoUrl, '')
})

test('normalizes all RIF types through the shared validator', () => {
  for (const [docType, body] of [
    ['V', '12345678'],
    ['E', '12345678'],
    ['J', '29889183'],
    ['G', '20000303'],
    ['C', '00123456']
  ] as const) {
    const digit = computeRifCheckDigit(docType, body)

    assert.equal(schema.parse({ ...company, rif: `${docType.toLowerCase()}${body}${digit}` }).rif, `${docType}-${body}-${digit}`)
  }

  assert.equal(schema.parse({ ...company, rif: 'V-12345678' }).rif, 'V-12345678')
  assert.equal(schema.parse({ ...company, rif: 'E-12345678' }).rif, 'E-12345678')
  assert.equal(schema.parse({ ...company, rif: 'v 123' }).rif, 'V-00000123')
})

test('reports RIF errors on the RIF field', () => {
  const cases = [
    ['', 'El RIF fiscal es obligatorio.'],
    ['   ', 'El RIF fiscal es obligatorio.'],
    ['X-12345678', 'Ingrese un RIF con prefijo V, E, J, G o C. Ej. J-29889183-1.'],
    ['12345678', 'Ingrese un RIF con prefijo V, E, J, G o C. Ej. J-29889183-1.'],
    ['J-29889A83-1', 'El número de un documento J debe contener solo números'],
    ['J-J29889183-1', 'El número de un documento J debe contener solo números'],
    ['J-298891831-1', 'El número de un documento J debe tener entre 1 y 8 dígitos'],
    ['J-2988918311', 'El número de un documento J debe tener entre 1 y 8 dígitos'],
    ['J-29889183', 'El RIF tipo J requiere dígito verificador'],
    ['G-20000303', 'El RIF tipo G requiere dígito verificador'],
    ['C-00123456', 'El RIF tipo C requiere dígito verificador'],
    ['J-29889183-9', 'RIF J-29889183-9 inválido: dígito verificador incorrecto'],
    ['J-298891839', 'RIF J-29889183-9 inválido: dígito verificador incorrecto']
  ]

  for (const [rif, message] of cases) {
    const result = schema.safeParse({ ...company, rif })

    assert.deepEqual(result.error?.issues.map(({ path, message }) => ({ path, message })), [{ path: ['rif'], message }])
  }
})

test('reports required, invalid and overlength billing emails', () => {
  const cases = [
    ['', 'El correo de facturación es obligatorio.'],
    ['   ', 'El correo de facturación es obligatorio.'],
    ['no-es-correo', 'Ingrese un correo de facturación válido.'],
    [`a@${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(63)}.${'e'.repeat(61)}.com`, 'El correo de facturación no puede superar los 255 caracteres.']
  ]

  for (const [emailFacturacion, message] of cases) {
    const result = schema.safeParse({ ...company, emailFacturacion })

    assert.deepEqual(result.error?.issues.map(({ path, message }) => ({ path, message })), [{ path: ['emailFacturacion'], message }])
  }
})

test('preserves unchanged legacy phones and rejects empty or changed invalid phones', () => {
  const legacyPhone = '+1 206 555-0199'
  const legacySchema = createCompanySettingsSchema(legacyPhone)

  assert.equal(legacySchema.parse({ ...company, telefonoCorporativo: ` ${legacyPhone} ` }).telefonoCorporativo, legacyPhone)

  for (const [telefonoCorporativo, message] of [['', REQUIRED_PHONE_ERROR], ['+1 206 555-0100', VE_PHONE_ERROR]]) {
    const result = legacySchema.safeParse({ ...company, telefonoCorporativo })

    assert.deepEqual(result.error?.issues.map(({ path, message }) => ({ path, message })), [{ path: ['telefonoCorporativo'], message }])
  }
})

test('requires the three company text fields and constrains the base currency', () => {
  const cases = [
    ['razonSocial', '   ', 'La razón social es obligatoria.'],
    ['nombreComercial', '', 'El nombre comercial es obligatorio.'],
    ['direccionFiscal', '   ', 'La dirección fiscal es obligatoria.'],
    ['monedaBase', 'EUR', 'Seleccione una moneda base válida.']
  ]

  for (const [field, value, message] of cases) {
    const result = schema.safeParse({ ...company, [field]: value })

    assert.deepEqual(result.error?.issues.map(({ path, message }) => ({ path, message })), [{ path: [field], message }])
  }

  assert.equal(schema.parse({ ...company, monedaBase: 'VES' }).monedaBase, 'VES')
})
