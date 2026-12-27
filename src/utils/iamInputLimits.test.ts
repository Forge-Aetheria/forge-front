import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  MAX_IAM_ARRAY_SIZE,
  exceedsIamArrayLimit,
  rolePermissionsLimitWarning,
  userRolesLimitWarning
} from './iamInputLimits'

describe('iamInputLimits (TICK-115)', () => {
  it('matches the backend IAM array limit', () => {
    assert.equal(MAX_IAM_ARRAY_SIZE, 500)
  })

  it('allows counts up to the limit and rejects counts above it', () => {
    assert.equal(exceedsIamArrayLimit(0), false)
    assert.equal(exceedsIamArrayLimit(1), false)
    assert.equal(exceedsIamArrayLimit(500), false)
    assert.equal(exceedsIamArrayLimit(501), true)
  })

  it('includes the limit and localized noun in the permission warning', () => {
    const warning = rolePermissionsLimitWarning()

    assert.match(warning, /\b500\b/)
    assert.match(warning, /permisos/)
  })

  it('includes the limit and localized noun in the role warning', () => {
    const warning = userRolesLimitWarning()

    assert.match(warning, /\b500\b/)
    assert.match(warning, /roles/)
  })
})
