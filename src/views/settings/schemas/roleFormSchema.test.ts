import assert from 'node:assert/strict'
import test from 'node:test'

import { roleFormSchema } from './roleFormSchema'
import { MAX_IAM_ARRAY_SIZE, rolePermissionsLimitWarning } from '@/utils/iamInputLimits'

const permissionId = '12345678-1234-4234-8234-123456789abc'
const role = { name: '  Supervisor  ', description: '  Gestión de inventario  ', permissionIds: [permissionId] }

test('accepts role values, trimming the name and optional description', () => {
  assert.deepEqual(roleFormSchema.parse(role), {
    name: 'Supervisor',
    description: 'Gestión de inventario',
    permissionIds: [permissionId]
  })
  assert.equal(roleFormSchema.parse({ name: role.name, permissionIds: [] }).description, undefined)
})

test('reports Spanish name and description errors on the corresponding fields', () => {
  const cases = [
    { field: 'name', value: '', message: 'El nombre del rol es obligatorio.' },
    { field: 'name', value: '   ', message: 'El nombre del rol es obligatorio.' },
    { field: 'name', value: 'a'.repeat(101), message: 'El nombre del rol no puede superar los 100 caracteres.' },
    { field: 'description', value: 'a'.repeat(501), message: 'La descripción no puede superar los 500 caracteres.' }
  ]

  for (const { field, value, message } of cases) {
    const result = roleFormSchema.safeParse({ ...role, [field]: value })

    assert.deepEqual(result.error?.issues.map(({ path, message }) => ({ path, message })), [{ path: [field], message }])
  }
})

test('reports the invalid permission UUID at its array index', () => {
  const result = roleFormSchema.safeParse({ ...role, permissionIds: [permissionId, 'no-uuid'] })

  assert.equal(result.error?.issues[0].message, 'Seleccione permisos válidos.')
  assert.deepEqual(result.error?.issues[0].path, ['permissionIds', 1])
})

test('accepts 500 permissions and rejects 501 with the shared warning', () => {
  const permissionIds = Array<string>(MAX_IAM_ARRAY_SIZE).fill(permissionId)

  assert.equal(roleFormSchema.safeParse({ ...role, permissionIds }).success, true)

  const result = roleFormSchema.safeParse({ ...role, permissionIds: [...permissionIds, permissionId] })

  assert.equal(result.error?.issues[0].message, rolePermissionsLimitWarning())
  assert.deepEqual(result.error?.issues[0].path, ['permissionIds'])
})
