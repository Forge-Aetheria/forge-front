import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  invalidateActiveBcvRateCache,
  subscribeBcvRateInvalidation
} from './bcvService'

describe('bcvService invalidation pub/sub (TICK-110)', () => {
  it('notifies all active subscribers synchronously when cache is invalidated', () => {
    let firstCount = 0
    let secondCount = 0

    const unsubFirst = subscribeBcvRateInvalidation(() => {
      firstCount += 1
    })

    const unsubSecond = subscribeBcvRateInvalidation(() => {
      secondCount += 1
    })

    try {
      invalidateActiveBcvRateCache()

      assert.equal(firstCount, 1)
      assert.equal(secondCount, 1)

      unsubFirst()
      invalidateActiveBcvRateCache()

      assert.equal(firstCount, 1)
      assert.equal(secondCount, 2)
    } finally {
      unsubFirst()
      unsubSecond()
    }
  })

  it('isolates errors thrown by one subscriber so remaining subscribers still receive notifications', () => {
    let healthyCalls = 0

    const unsubBroken = subscribeBcvRateInvalidation(() => {
      throw new Error('listener boom')
    })

    const unsubHealthy = subscribeBcvRateInvalidation(() => {
      healthyCalls += 1
    })

    try {
      assert.doesNotThrow(() => invalidateActiveBcvRateCache())
      assert.equal(healthyCalls, 1)
    } finally {
      unsubBroken()
      unsubHealthy()
    }
  })
})
