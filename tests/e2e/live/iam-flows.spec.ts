import { expect, test } from './helpers/fixtures'
import { recordOperation } from './helpers/coverage-store'
import { E2E_ADMIN } from './helpers/fixtures-data'
import { liveGraphql } from './helpers/graphql'

const GET_PERMISSIONS = `query GetPermissions { permissions(take: 10) { id action } }`

const CREATE_ROLE = `
  mutation CreateRole($input: CrearRoleInput!) {
    createRole(input: $input) { id name description isSystem }
  }
`

const UPDATE_ROLE = `
  mutation UpdateRole($input: ActualizarRoleInput!) {
    updateRole(input: $input) { id name }
  }
`

const GET_ASSIGNABLE_ROLES = `query GetAssignableRoles { assignableRoles(take: 10) { id name } }`

const SET_ROLE_PERMISSIONS = `
  mutation SetRolePermissions($id: ID!, $permissionIds: [ID!]!) {
    setRolePermissions(id: $id, permissionIds: $permissionIds) {
      id
      permissions { permission { action } }
    }
  }
`

const ASSIGN_ROLE = `
  mutation AssignRoleToUser($roleId: ID!, $userId: ID!) {
    assignRoleToUser(roleId: $roleId, userId: $userId) { id roleId userId }
  }
`

const REVOKE_ROLE = `
  mutation RevokeRoleFromUser($roleId: ID!, $userId: ID!) {
    revokeRoleFromUser(roleId: $roleId, userId: $userId)
  }
`

const GET_TENANT_USER = `
  query GetTenantUser($id: ID!) { tenantUser(id: $id) { id email name } }
`

const DELETE_ROLE = `mutation DeleteRole($id: ID!) { deleteRole(id: $id) { id name deletedAt } }`

test.describe('Live IAM operations', () => {
  test('covers role lifecycle, permissions and assignment', { tag: ['@op'] }, async () => {
    const marker = Date.now()

    const permissions = await liveGraphql<{ permissions: Array<{ id: string; action: string }> }>(
      GET_PERMISSIONS
    )

    recordOperation('GetPermissions')
    expect(permissions.permissions.length).toBeGreaterThan(0)

    const role = await liveGraphql<{ createRole: { id: string; name: string; isSystem: boolean } }>(
      CREATE_ROLE,
      { input: { name: `E2E Role ${marker}`, description: 'live-flow' } }
    )

    recordOperation('CreateRole')
    expect(role.createRole.id).toBeTruthy()
    expect(role.createRole.isSystem).toBe(false)

    const updated = await liveGraphql<{ updateRole: { name: string } }>(UPDATE_ROLE, {
      input: { id: role.createRole.id, name: `E2E Role ${marker} updated` }
    })

    recordOperation('UpdateRole')
    expect(updated.updateRole.name).toContain('updated')

    const assignable = await liveGraphql<{ assignableRoles: Array<{ id: string }> }>(
      GET_ASSIGNABLE_ROLES
    )

    recordOperation('GetAssignableRoles')
    expect(assignable.assignableRoles.some((item) => item.id === role.createRole.id)).toBe(true)

    const permissionIds = permissions.permissions.slice(0, 1).map((item) => item.id)

    const assignedPermissions = await liveGraphql<{
      setRolePermissions: { id: string; permissions: Array<{ permission: { action: string } }> }
    }>(SET_ROLE_PERMISSIONS, { id: role.createRole.id, permissionIds })

    recordOperation('SetRolePermissions')
    expect(assignedPermissions.setRolePermissions.permissions.length).toBe(permissionIds.length)

    const assignment = await liveGraphql<{ assignRoleToUser: { roleId: string; userId: string } }>(
      ASSIGN_ROLE,
      { roleId: role.createRole.id, userId: E2E_ADMIN.id }
    )

    recordOperation('AssignRoleToUser')
    expect(assignment.assignRoleToUser.roleId).toBe(role.createRole.id)

    const tenantUser = await liveGraphql<{ tenantUser: { id: string; email: string } }>(
      GET_TENANT_USER,
      { id: E2E_ADMIN.id }
    )

    recordOperation('GetTenantUser')
    expect(tenantUser.tenantUser.id).toBe(E2E_ADMIN.id)

    const revoked = await liveGraphql<{ revokeRoleFromUser: boolean }>(REVOKE_ROLE, {
      roleId: role.createRole.id,
      userId: E2E_ADMIN.id
    })

    recordOperation('RevokeRoleFromUser')
    expect(revoked.revokeRoleFromUser).toBe(true)

    const deleted = await liveGraphql<{ deleteRole: { id: string } }>(DELETE_ROLE, {
      id: role.createRole.id
    })

    recordOperation('DeleteRole')
    expect(deleted.deleteRole.id).toBe(role.createRole.id)
  })
})
