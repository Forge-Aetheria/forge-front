import { describe, it, mock } from 'node:test'
import assert from 'node:assert/strict'

import type { AuthSession, AuthenticatedUser } from '../types/authTypes'
import type { RefreshOutcome } from './authSessionCoordinator'
import {
  MAX_TIMEOUT_MS,
  REFRESH_LEAD_SECONDS,
  computeProactiveDelayMs,
  createSessionLifecycleController,
  resolveInitialSession
} from './authSessionLifecycle'

function makeSession(expiresAt: number, accessToken = 'token-initial'): AuthSession {
  return {
    accessToken,
    refreshToken: '',
    tokenType: 'bearer',
    expiresIn: 3600,
    expiresAt
  }
}

const sampleUser: AuthenticatedUser = {
  id: 'usr-1',
  email: 'admin@forge.test',
  tenantId: 'ten-1',
  tenantName: 'Forge Demo',
  tenantSlug: 'forge-demo'
}

describe('authSessionLifecycle (TICK-100)', () => {
  it('AC-001: resolveInitialSession returns the refreshed session (not stale storedSession) on mount', async () => {
    const stale = makeSession(1_000, 'stale-token')
    const rotated = makeSession(4_600, 'rotated-token')

    const result = await resolveInitialSession({
      getStoredSession: () => stale,
      getStoredUser: () => sampleUser,
      refreshSession: async () => rotated,
      nowMs: () => 2_000 * 1000
    })

    assert.equal(result.authenticated, true)
    assert.equal(result.session?.accessToken, 'rotated-token')
    assert.equal(result.session?.expiresAt, 4_600)
    assert.equal(result.user?.email, 'admin@forge.test')
  })

  it('AC-002: schedules proactive refresh 60s before expiresAt, updates state, and reschedules', async () => {
    const baseMs = 1_700_000_000_000

    mock.timers.enable({ apis: ['setTimeout', 'Date'], now: baseMs })

    try {
      const nowEpoch = Math.floor(baseMs / 1000)
      const initialSession = makeSession(nowEpoch + 3600, 'tok-1')
      const rotatedSession = makeSession(nowEpoch + 7200, 'tok-2')
      let stored: AuthSession | null = initialSession
      let refreshCalls = 0
      const updatedSessions: AuthSession[] = []

      const controller = createSessionLifecycleController({
        requestRefresh: async (): Promise<RefreshOutcome> => {
          refreshCalls += 1
          stored = rotatedSession

          return { status: 'refreshed', session: rotatedSession }
        },
        getStoredSession: () => stored,
        onSessionUpdated: s => updatedSessions.push(s),
        onSessionExpired: () => {
          assert.fail('onSessionExpired must not be called on successful refresh')
        },
        onRemoteSignOut: () => {},
        isOnline: () => true
      })

      controller.syncSession(initialSession)

      // 1s before the 60s lead window -> no refresh yet
      mock.timers.tick((3600 - REFRESH_LEAD_SECONDS - 1) * 1000)
      await Promise.resolve()
      assert.equal(refreshCalls, 0)

      // At exactly expiresAt - 60s -> triggers 1 refresh
      mock.timers.tick(1000)
      await Promise.resolve()
      await Promise.resolve()

      assert.equal(refreshCalls, 1)
      assert.equal(updatedSessions.length, 1)
      assert.equal(updatedSessions[0].accessToken, 'tok-2')

      // Advance to next window (3600s later) -> triggers second proactive refresh
      mock.timers.tick(3600 * 1000)
      await Promise.resolve()
      await Promise.resolve()

      assert.equal(refreshCalls, 2)

      controller.stop()
    } finally {
      mock.timers.reset()
    }
  })

  it('AC-003: preserves session on transient_error and retries with bounded backoff, or immediately on online', async () => {
    const baseMs = 1_700_000_000_000

    mock.timers.enable({ apis: ['setTimeout', 'Date'], now: baseMs })

    try {
      const nowEpoch = Math.floor(baseMs / 1000)
      const initialSession = makeSession(nowEpoch + 50, 'tok-1')
      const rotatedSession = makeSession(nowEpoch + 3650, 'tok-2')
      let refreshCalls = 0
      let expiredCalls = 0
      const updatedSessions: AuthSession[] = []

      const controller = createSessionLifecycleController({
        requestRefresh: async (): Promise<RefreshOutcome> => {
          refreshCalls += 1

          if (refreshCalls === 1) {
            return { status: 'transient_error', message: '503', code: 'HTTP_503' }
          }

          return { status: 'refreshed', session: rotatedSession }
        },
        getStoredSession: () => initialSession,
        onSessionUpdated: s => updatedSessions.push(s),
        onSessionExpired: () => {
          expiredCalls += 1
        },
        onRemoteSignOut: () => {},
        isOnline: () => true,
        retryBaseMs: 15_000,
        retryMaxMs: 30_000
      })

      controller.syncSession(initialSession)

      // Within lead window (50s < 60s) -> fires at 0ms
      mock.timers.tick(0)
      await Promise.resolve()
      await Promise.resolve()

      assert.equal(refreshCalls, 1)
      assert.equal(expiredCalls, 0)

      // Advance 15s backoff -> retries and succeeds
      mock.timers.tick(15_000)
      await Promise.resolve()
      await Promise.resolve()

      assert.equal(refreshCalls, 2)
      assert.equal(expiredCalls, 0)
      assert.equal(updatedSessions.length, 1)
      assert.equal(updatedSessions[0].accessToken, 'tok-2')

      controller.stop()
    } finally {
      mock.timers.reset()
    }
  })

  it('AC-004: delegates to onSessionExpired when proactive refresh returns unauthenticated', async () => {
    const baseMs = 1_700_000_000_000

    mock.timers.enable({ apis: ['setTimeout', 'Date'], now: baseMs })

    try {
      const nowEpoch = Math.floor(baseMs / 1000)
      const initialSession = makeSession(nowEpoch + 30, 'tok-1')
      let expiredCalls = 0

      const controller = createSessionLifecycleController({
        requestRefresh: async (): Promise<RefreshOutcome> => ({ status: 'unauthenticated' }),
        getStoredSession: () => initialSession,
        onSessionUpdated: () => {},
        onSessionExpired: () => {
          expiredCalls += 1
        },
        onRemoteSignOut: () => {},
        isOnline: () => true
      })

      controller.syncSession(initialSession)
      mock.timers.tick(0)
      await Promise.resolve()
      await Promise.resolve()

      assert.equal(expiredCalls, 1)

      controller.stop()
    } finally {
      mock.timers.reset()
    }
  })

  it('AC-005: triggers single refresh on visibilitychange/online near expiry and skips while offline', async () => {
    const baseMs = 1_700_000_000_000

    mock.timers.enable({ apis: ['setTimeout', 'Date'], now: baseMs })

    try {
      const nowEpoch = Math.floor(baseMs / 1000)
      const initialSession = makeSession(nowEpoch + 45, 'tok-1')
      const rotatedSession = makeSession(nowEpoch + 3645, 'tok-2')
      let online = false
      let visibility: DocumentVisibilityState = 'visible'
      let refreshCalls = 0

      const controller = createSessionLifecycleController({
        requestRefresh: async (): Promise<RefreshOutcome> => {
          refreshCalls += 1

          return { status: 'refreshed', session: rotatedSession }
        },
        getStoredSession: () => initialSession,
        onSessionUpdated: () => {},
        onSessionExpired: () => {},
        onRemoteSignOut: () => {},
        isOnline: () => online,
        getVisibilityState: () => visibility
      })

      controller.syncSession(initialSession)

      // Offline: timer + visibilitychange do not call refresh
      mock.timers.tick(0)
      controller.handleVisibilityChange()
      await Promise.resolve()
      assert.equal(refreshCalls, 0)

      // Hidden tab even when online: does not call refresh
      online = true
      visibility = 'hidden'
      controller.handleVisibilityChange()
      await Promise.resolve()
      assert.equal(refreshCalls, 0)

      // Online event triggers immediate refresh
      visibility = 'visible'
      controller.handleOnline()
      await Promise.resolve()
      await Promise.resolve()

      assert.equal(refreshCalls, 1)

      controller.stop()
    } finally {
      mock.timers.reset()
    }
  })

  it('AC-006: remote SESSION_REFRESHED updates session and reschedules timer without calling refresh', async () => {
    const baseMs = 1_700_000_000_000

    mock.timers.enable({ apis: ['setTimeout', 'Date'], now: baseMs })

    try {
      const nowEpoch = Math.floor(baseMs / 1000)
      const initialSession = makeSession(nowEpoch + 120, 'tok-1')
      const siblingRotated = makeSession(nowEpoch + 3720, 'tok-from-sibling')
      let stored: AuthSession | null = initialSession
      let refreshCalls = 0
      const updatedSessions: AuthSession[] = []

      const controller = createSessionLifecycleController({
        requestRefresh: async (): Promise<RefreshOutcome> => {
          refreshCalls += 1

          return { status: 'refreshed', session: siblingRotated }
        },
        getStoredSession: () => stored,
        onSessionUpdated: s => updatedSessions.push(s),
        onSessionExpired: () => {},
        onRemoteSignOut: () => {},
        isOnline: () => true
      })

      controller.syncSession(initialSession)

      // Sibling tab refreshed and updated localStorage
      stored = siblingRotated
      controller.handleRemoteEvent({
        type: 'SESSION_REFRESHED',
        expiresAt: siblingRotated.expiresAt,
        expiresIn: siblingRotated.expiresIn,
        senderId: 'tab-B',
        timestamp: Date.now()
      })

      assert.equal(updatedSessions.length, 1)
      assert.equal(updatedSessions[0].accessToken, 'tok-from-sibling')

      // Old expiry window (60s from now) must NOT fire a refresh because timer was rescheduled
      mock.timers.tick(120 * 1000)
      await Promise.resolve()

      assert.equal(refreshCalls, 0)

      controller.stop()
    } finally {
      mock.timers.reset()
    }
  })

  it('AC-007: remote SESSION_SIGNED_OUT cancels timers and invokes onRemoteSignOut with 0 refresh calls', async () => {
    const baseMs = 1_700_000_000_000

    mock.timers.enable({ apis: ['setTimeout', 'Date'], now: baseMs })

    try {
      const nowEpoch = Math.floor(baseMs / 1000)
      const initialSession = makeSession(nowEpoch + 120, 'tok-1')
      let refreshCalls = 0
      let remoteSignOutCalls = 0

      const controller = createSessionLifecycleController({
        requestRefresh: async (): Promise<RefreshOutcome> => {
          refreshCalls += 1

          return { status: 'unauthenticated' }
        },
        getStoredSession: () => initialSession,
        onSessionUpdated: () => {},
        onSessionExpired: () => {},
        onRemoteSignOut: () => {
          remoteSignOutCalls += 1
        },
        isOnline: () => true
      })

      controller.syncSession(initialSession)

      controller.handleRemoteEvent({
        type: 'SESSION_SIGNED_OUT',
        reason: 'sign_out',
        senderId: 'tab-B',
        timestamp: Date.now()
      })

      assert.equal(remoteSignOutCalls, 1)

      // Advancing past old expiry must not trigger any refresh
      mock.timers.tick(200 * 1000)
      await Promise.resolve()

      assert.equal(refreshCalls, 0)

      controller.stop()
    } finally {
      mock.timers.reset()
    }
  })

  it('AC-008: clamps setTimeout delay to 2_147_483_647 ms and does not fire premature refresh', async () => {
    const baseMs = 1_700_000_000_000
    const nowEpoch = Math.floor(baseMs / 1000)

    // 40 days in the future (> 24.8 days int32 limit)
    const farFutureExpiresAt = nowEpoch + 40 * 24 * 3600

    const computed = computeProactiveDelayMs(farFutureExpiresAt, baseMs)

    assert.equal(computed.delayMs, MAX_TIMEOUT_MS)
    assert.equal(computed.clamped, true)

    mock.timers.enable({ apis: ['setTimeout', 'Date'], now: baseMs })

    try {
      const longSession = makeSession(farFutureExpiresAt, 'tok-long')
      let refreshCalls = 0

      const controller = createSessionLifecycleController({
        requestRefresh: async (): Promise<RefreshOutcome> => {
          refreshCalls += 1

          return { status: 'refreshed', session: longSession }
        },
        getStoredSession: () => longSession,
        onSessionUpdated: () => {},
        onSessionExpired: () => {},
        onRemoteSignOut: () => {},
        isOnline: () => true
      })

      controller.syncSession(longSession)

      // Advancing the clamped chunk (~24.8 days) reschedules without refreshing prematurely
      mock.timers.tick(MAX_TIMEOUT_MS)
      await Promise.resolve()

      assert.equal(refreshCalls, 0)

      controller.stop()
    } finally {
      mock.timers.reset()
    }
  })
})
