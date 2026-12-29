import assert from 'node:assert/strict'
import test from 'node:test'

import { contactPersonSchema, terceroFormSchema } from './contactFormSchema'
import { INTERNATIONAL_PHONE_ERROR, REQUIRED_PHONE_ERROR, VE_PHONE_ERROR } from '@/utils/phone'

const person = {
  nombre: 'María Pérez',
  cargo: 'Ventas',
  telefono: '0412-1234567',
  email: '',
  rol: 'VENTAS'
}

const contact = {
  tipo: 'EMPRESA',
  nombre_razon_social: 'Empresa C.A.',
  identificacion: 'J-12345678-9',
  is_cliente: true,
  telefono_principal: '0412-1234567',
  email_principal: '',
  direccion: 'Av. Principal',
  ciudad: 'Caracas',
  estado: 'Distrito Capital'
}

test('defaults to NACIONAL and normalizes the principal and person phones', () => {
  const result = terceroFormSchema.parse({
    ...contact, telefono_principal: '+58 286-9614410', contactos_referentes: [person]
  })

  assert.equal(result.origen, 'NACIONAL')
  assert.equal(result.telefono_principal, '+58 286-9614410')
  assert.equal(result.telefono_principal.length, 15)
  assert.equal(result.contactos_referentes[0].telefono, '+58 412-1234567')
  assert.equal(contactPersonSchema.parse(person).telefono, '+58 412-1234567')
  assert.equal(terceroFormSchema.parse(contact).telefono_principal, '+58 412-1234567')
})

test('reports invalid national phones on the principal and nested person fields', () => {
  for (const telefono of ['hola mundo', '0415-1234567', '0412-123']) {
    const { error } = terceroFormSchema.safeParse({
      ...contact, telefono_principal: telefono, contactos_referentes: [{ ...person, telefono }]
    })

    assert.deepEqual(error?.issues.map(({ path, message }) => ({ path, message })), [
      { path: ['telefono_principal'], message: VE_PHONE_ERROR },
      { path: ['contactos_referentes', 0, 'telefono'], message: VE_PHONE_ERROR }
    ])
  }
})

test('EXTRANJERO preserves international formatting for every phone', () => {
  const telefono = '+1 (206) 555-0199'

  const result = terceroFormSchema.parse({
    ...contact, origen: 'EXTRANJERO', telefono_principal: `  ${telefono} `,
    contactos_referentes: [{ ...person, telefono: `  ${telefono} ` }]
  })

  assert.equal(result.telefono_principal, telefono)
  assert.equal(result.contactos_referentes[0].telefono, telefono)
})

test('reports invalid foreign phone characters and lengths on the corresponding paths', () => {
  for (const telefono of ['hola mundo', '123456', '1'.repeat(21), '555.1234']) {
    const { error } = terceroFormSchema.safeParse({
      ...contact, origen: 'EXTRANJERO', telefono_principal: telefono,
      contactos_referentes: [{ ...person, telefono }]
    })

    assert.deepEqual(error?.issues.map(({ path, message }) => ({ path, message })), [
      { path: ['telefono_principal'], message: INTERNATIONAL_PHONE_ERROR },
      { path: ['contactos_referentes', 0, 'telefono'], message: INTERNATIONAL_PHONE_ERROR }
    ])
  }
})

test('retains required phone errors and the business relationship rule', () => {
  const { error } = terceroFormSchema.safeParse({
    ...contact, telefono_principal: '  ', contactos_referentes: [{ ...person, telefono: '' }]
  })

  assert.deepEqual(error?.issues.map(({ path, message }) => ({ path, message })), [
    { path: ['telefono_principal'], message: 'El teléfono principal es obligatorio.' },
    { path: ['contactos_referentes', 0, 'telefono'], message: REQUIRED_PHONE_ERROR }
  ])
  assert.deepEqual(terceroFormSchema.safeParse({ ...contact, is_cliente: false }).error?.issues[0].path, ['is_cliente'])
})
