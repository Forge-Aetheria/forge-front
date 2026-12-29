import assert from 'node:assert/strict'
import test from 'node:test'

import { createEditUserFormSchema, createUserFormSchema, editUserFormSchema } from './userFormSchema'
import { MAX_IAM_ARRAY_SIZE, userRolesLimitWarning } from '@/utils/iamInputLimits'
import { VE_PHONE_ERROR } from '@/utils/phone'

const roleId = '12345678-1234-4234-8234-123456789abc'
const createUser = { nombre: '  María  ', email: '  Maria@empresa.com  ', telefono: '  +58 412-1234567  ', initialRoleId: roleId }
const editUser = { nombre: createUser.nombre, telefono: createUser.telefono, roleIds: [roleId], estado: 'INACTIVO' }

test('accepts create and edit values, trimming profile fields and defaulting the status on creation', () => {
  assert.deepEqual(createUserFormSchema.parse(createUser), {
    nombre: 'María',
    email: 'Maria@empresa.com',
    telefono: '+58 412-1234567',
    initialRoleId: roleId,
    estado: 'ACTIVO'
  })
  assert.deepEqual(editUserFormSchema.parse(editUser), {
    nombre: 'María',
    telefono: '+58 412-1234567',
    roleIds: [roleId],
    estado: 'INACTIVO'
  })
  assert.equal(editUserFormSchema.parse({ ...editUser, telefono: undefined }).telefono, undefined)
})

test('reports Spanish name and phone errors in both modes', () => {
  const cases = [
    { field: 'nombre', value: '', message: 'El nombre es obligatorio.' },
    { field: 'nombre', value: '   ', message: 'El nombre es obligatorio.' },
    { field: 'nombre', value: 'a'.repeat(151), message: 'El nombre no puede superar los 150 caracteres.' },
    { field: 'telefono', value: 'hola mundo', message: VE_PHONE_ERROR },
    { field: 'telefono', value: '0412-123', message: VE_PHONE_ERROR },
    { field: 'telefono', value: '0415-1234567', message: VE_PHONE_ERROR },
    { field: 'telefono', value: '1'.repeat(31), message: 'El teléfono no puede superar los 30 caracteres.' }
  ]

  for (const { field, value, message } of cases) {
    for (const result of [
      createUserFormSchema.safeParse({ ...createUser, [field]: value }),
      editUserFormSchema.safeParse({ ...editUser, [field]: value })
    ]) {
      assert.deepEqual(result.error?.issues.map(({ path, message }) => ({ path, message })), [{ path: [field], message }])
    }
  }
})

test('reports email errors on the create email field', () => {
  const cases = [
    [undefined, 'El correo electrónico es obligatorio.'],
    ['   ', 'El correo electrónico es obligatorio.'],
    ['no-es-correo', 'Ingrese un correo electrónico válido.'],
    [`a@${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(63)}.${'e'.repeat(61)}.com`, 'El correo electrónico no puede superar los 255 caracteres.']
  ]

  for (const [email, message] of cases) {
    const result = createUserFormSchema.safeParse({ ...createUser, email })

    assert.deepEqual(result.error?.issues.map(({ path, message }) => ({ path, message })), [{ path: ['email'], message }])
  }
})

test('requires a UUID for the initial role and validates each edited role ID', () => {
  for (const initialRoleId of [undefined, '', 'no-uuid']) {
    const result = createUserFormSchema.safeParse({ ...createUser, initialRoleId })

    assert.equal(result.error?.issues[0].message, 'Seleccione un rol inicial válido.')
    assert.deepEqual(result.error?.issues[0].path, ['initialRoleId'])
  }

  const result = editUserFormSchema.safeParse({ ...editUser, roleIds: [roleId, 'no-uuid'] })

  assert.equal(result.error?.issues[0].message, 'Seleccione roles válidos.')
  assert.deepEqual(result.error?.issues[0].path, ['roleIds', 1])
})

test('accepts zero and 500 roles and rejects 501 with the shared warning', () => {
  const roleIds = Array<string>(MAX_IAM_ARRAY_SIZE).fill(roleId)

  assert.equal(editUserFormSchema.safeParse({ ...editUser, roleIds: [] }).success, true)
  assert.equal(editUserFormSchema.safeParse({ ...editUser, roleIds }).success, true)

  const result = editUserFormSchema.safeParse({ ...editUser, roleIds: [...roleIds, roleId] })

  assert.equal(result.error?.issues[0].message, userRolesLimitWarning())
  assert.deepEqual(result.error?.issues[0].path, ['roleIds'])
})

test('clears empty optional phones on create and edit', () => {
  for (const telefono of ['', '  ']) {
    assert.equal(createUserFormSchema.parse({ ...createUser, telefono }).telefono, undefined)
    assert.equal(createEditUserFormSchema(editUser.telefono).parse({ ...editUser, telefono }).telefono, undefined)
  }
})

test('only validates the format and length of modified edit phones', () => {
  for (const legacy of ['hola mundo', '+1 206 555 0199', '1'.repeat(31)]) {
    const schema = createEditUserFormSchema(` ${legacy} `)

    assert.equal(schema.parse({ ...editUser, telefono: legacy }).telefono, legacy)
    assert.equal(schema.parse({ ...editUser, telefono: '0412-1234567' }).telefono, '+58 412-1234567')
    assert.deepEqual(
      schema.safeParse({ ...editUser, telefono: '0412-123' }).error?.issues.map(({ path, message }) => ({ path, message })),
      [{ path: ['telefono'], message: VE_PHONE_ERROR }]
    )
  }
})
