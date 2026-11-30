import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  isOwnerRole,
  normalizeRole,
  resolveIdentityAvatar
} from './identityAvatar'

const input = (overrides = {}) => ({
  role: 'ADMIN',
  tenantLogoUrl: 'https://example.com/logo.png',
  userAvatarUrl: 'https://example.com/user.png',
  tenantName: 'Forge E2E Tenant',
  userName: 'E2E Admin',
  ...overrides
})

describe('normalizeRole', () => {
  it('normalizes to uppercase and defaults to UNASSIGNED', () => {
    assert.equal(normalizeRole('admin'), 'ADMIN')
    assert.equal(normalizeRole(' Owner '), 'OWNER')
    assert.equal(normalizeRole(null), 'UNASSIGNED')
    assert.equal(normalizeRole(''), 'UNASSIGNED')
  })
})

describe('isOwnerRole', () => {
  it('treats ADMIN and OWNER as owner-like', () => {
    assert.equal(isOwnerRole('ADMIN'), true)
    assert.equal(isOwnerRole('OWNER'), true)
    assert.equal(isOwnerRole('admin'), true)
  })

  it('treats other roles and unknown as non-owner', () => {
    assert.equal(isOwnerRole('VENTAS'), false)
    assert.equal(isOwnerRole('COMPRAS'), false)
    assert.equal(isOwnerRole('ALMACEN'), false)
    assert.equal(isOwnerRole('CAJERO_POS'), false)
    assert.equal(isOwnerRole('UNASSIGNED'), false)
    assert.equal(isOwnerRole(undefined), false)
  })
})

describe('resolveIdentityAvatar', () => {
  it('ADMIN/OWNER use the tenant logo', () => {
    for (const role of ['ADMIN', 'OWNER']) {
      const result = resolveIdentityAvatar(input({ role }))

      assert.equal(result.image, 'https://example.com/logo.png')
      assert.equal(result.initials, 'FE')
    }
  })

  it('non-admin roles use the personal avatar', () => {
    for (const role of ['VENTAS', 'COMPRAS', 'ALMACEN', 'CAJERO_POS', 'UNASSIGNED']) {
      const result = resolveIdentityAvatar(input({ role }))

      assert.equal(result.image, 'https://example.com/user.png')
      assert.equal(result.initials, 'E')
    }
  })

  it('owner without logo falls back to tenant initials (never the avatar)', () => {
    const result = resolveIdentityAvatar(input({ role: 'ADMIN', tenantLogoUrl: null }))

    assert.equal(result.image, null)
    assert.equal(result.initials, 'FE')
  })

  it('non-owner without avatar falls back to user initials (never the logo)', () => {
    const result = resolveIdentityAvatar(input({ role: 'VENTAS', userAvatarUrl: null }))

    assert.equal(result.image, null)
    assert.equal(result.initials, 'E')
  })

  it('unknown role behaves as non-owner', () => {
    const result = resolveIdentityAvatar(input({ role: 'GHOST' }))

    assert.equal(result.image, 'https://example.com/user.png')
  })
})
