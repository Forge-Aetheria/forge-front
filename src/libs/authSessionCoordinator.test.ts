import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'

import {
  buildSessionExpiredLoginUrl,
  isPublicAuthPath,
  notifySessionExpired,
  registerAuthHandlers,
  requestSessionRefresh,
  resetAuthCoordinatorForTests,
  resetSessionExpirationGuard,
  subscribeSessionExpired,
  subscribeSessionRefreshed,
  type RefreshOutcome
} from './authSessionCoordinator'
import { AUTH_BROADCAST_CHANNEL_NAME, resetAuthBroadcastForTests } from './authBroadcast'
import type { AuthSession } from '../types/authTypes'

const originalWindow = (globalThis as { window?: unknown }).window

const mockSession: AuthSession = {
  accessToken: 'rotated-access-token',
  refreshToken: '',
  tokenType: 'bearer',
  expiresIn: 3600,
  expiresAt: Math.floor(Date.now() / 1000) + 3600
}

function setMockWindowLocation(pathname: string, search = ''): void {
  ;(globalThis as { window?: unknown }).window = {
    location: {
      pathname,
      search,
      assign: () => {}
    }
  }
}

afterEach(() => {
  resetAuthCoordinatorForTests()
  resetAuthBroadcastForTests()

  if (originalWindow === undefined) {
    delete (globalThis as { window?: unknown }).window
  } else {
    ;(globalThis as { window?: unknown }).window = originalWindow
  }
})

describe('authSessionCoordinator', () => {
  it('coalesces 5 concurrent refresh calls into a single in-flight request (REQ-S-001)', async () => {
    let calls = 0

    registerAuthHandlers({
      refresh: async () => {
        calls += 1
        await new Promise(resolve => setTimeout(resolve, 15))

        return { status: 'refreshed', session: mockSession }
      },
      clearSession: () => {}
    })

    const results = await Promise.all([
      requestSessionRefresh(),
      requestSessionRefresh(),
      requestSessionRefresh(),
      requestSessionRefresh(),
      requestSessionRefresh()
    ])

    assert.equal(calls, 1)

    for (const result of results) {
      assert.equal(result.status, 'refreshed')
      assert.equal(result.session.accessToken, 'rotated-access-token')
    }
  })

  it('clears the in-flight promise in finally so subsequent expirations trigger a fresh call (REQ-E-004)', async () => {
    let calls = 0

    registerAuthHandlers({
      refresh: async (): Promise<RefreshOutcome> => {
        calls += 1

        if (calls === 1) {
          throw new Error('temporary network drop')
        }

        return { status: 'refreshed', session: mockSession }
      },
      clearSession: () => {}
    })

    const first = await requestSessionRefresh()

    assert.equal(first.status, 'transient_error')
    assert.equal(first.code, 'NETWORK_ERROR')

    const second = await requestSessionRefresh()

    assert.equal(calls, 2)
    assert.equal(second.status, 'refreshed')
  })

  it('suppresses duplicate expiration cleanups and redirects during a concurrent burst (REQ-S-003)', () => {
    setMockWindowLocation('/sales/orders', '?status=open')

    let clearCalls = 0
    let listenerCalls = 0
    const navigated: string[] = []

    registerAuthHandlers({
      refresh: async () => ({ status: 'unauthenticated' }),
      clearSession: () => {
        clearCalls += 1
      },
      navigate: url => {
        navigated.push(url)
      }
    })

    const unsubscribe = subscribeSessionExpired(() => {
      listenerCalls += 1
    })

    notifySessionExpired()
    notifySessionExpired()
    notifySessionExpired()

    assert.equal(clearCalls, 1)
    assert.equal(listenerCalls, 1)
    assert.deepEqual(navigated, ['/login?redirectTo=%2Fsales%2Forders%3Fstatus%3Dopen'])

    unsubscribe()
    resetSessionExpirationGuard()
  })

  it('clears state and notifies listeners without redirecting when already on a public auth route (REQ-S-002)', () => {
    for (const publicPath of ['/login', '/register', '/forgot-password', '/reset-password', '/verify-email']) {
      resetAuthCoordinatorForTests()
      setMockWindowLocation(publicPath, '?token=abc')

      let clearCalls = 0
      let listenerCalls = 0
      const navigated: string[] = []

      registerAuthHandlers({
        refresh: async () => ({ status: 'unauthenticated' }),
        clearSession: () => {
          clearCalls += 1
        },
        navigate: url => {
          navigated.push(url)
        }
      })

      subscribeSessionExpired(() => {
        listenerCalls += 1
      })

      assert.equal(isPublicAuthPath(publicPath), true)
      notifySessionExpired()

      assert.equal(clearCalls, 1)
      assert.equal(listenerCalls, 1)
      assert.deepEqual(navigated, [])
    }
  })

  it('sanitizes redirectTo targets and rejects open-redirect payloads (REQ-U-004, REQ-N-004)', () => {
    assert.equal(buildSessionExpiredLoginUrl('/inventory?page=2'), '/login?redirectTo=%2Finventory%3Fpage%3D2')
    assert.equal(buildSessionExpiredLoginUrl('/'), '/login')
    assert.equal(buildSessionExpiredLoginUrl('/login?redirectTo=/home'), '/login')
    assert.equal(buildSessionExpiredLoginUrl('//evil.example/phish'), '/login')
    assert.equal(buildSessionExpiredLoginUrl('/\\evil.example'), '/login')
    assert.equal(buildSessionExpiredLoginUrl('/home\r\nSet-Cookie: a=b'), '/login')
  })

  it('notifies subscribeSessionRefreshed listeners on successful refresh (TICK-100 / REQ-E-002)', async () => {
    const received: AuthSession[] = []

    const unsubscribe = subscribeSessionRefreshed(session => {
      received.push(session)
    })

    registerAuthHandlers({
      refresh: async () => ({ status: 'refreshed', session: mockSession }),
      clearSession: () => {}
    })

    const outcome = await requestSessionRefresh()

    assert.equal(outcome.status, 'refreshed')
    assert.equal(received.length, 1)
    assert.equal(received[0].accessToken, 'rotated-access-token')

    unsubscribe()
  })

  it('broadcasts SESSION_SIGNED_OUT (session_expired) when notifySessionExpired runs (TICK-100 / REQ-E-006)', () => {
    const originalBC = globalThis.BroadcastChannel
    const receivedByPeer: unknown[] = []

    class TestBroadcastChannel {
      static peers = new Set<TestBroadcastChannel>()
      readonly name: string
      onmessage: ((ev: MessageEvent<unknown>) => void) | null = null

      constructor(name: string) {
        this.name = name
        TestBroadcastChannel.peers.add(this)
      }

      postMessage(data: unknown): void {
        for (const peer of TestBroadcastChannel.peers) {
          if (peer !== this && peer.name === this.name && peer.onmessage) {
            peer.onmessage({ data } as MessageEvent<unknown>)
          }
        }
      }

      close(): void {
        TestBroadcastChannel.peers.delete(this)
      }
    }

    Object.defineProperty(globalThis, 'BroadcastChannel', {
      value: TestBroadcastChannel,
      configurable: true,
      writable: true
    })

    try {
      resetAuthBroadcastForTests('coordinator-tab')
      const peer = new TestBroadcastChannel(AUTH_BROADCAST_CHANNEL_NAME)

      peer.onmessage = ev => receivedByPeer.push(ev.data)
      setMockWindowLocation('/sales')

      registerAuthHandlers({
        refresh: async () => ({ status: 'unauthenticated' }),
        clearSession: () => {},
        navigate: () => {}
      })

      notifySessionExpired()

      assert.equal(receivedByPeer.length, 1)
      const msg = receivedByPeer[0] as Record<string, unknown>

      assert.equal(msg.type, 'SESSION_SIGNED_OUT')
      assert.equal(msg.reason, 'session_expired')

      peer.close()
    } finally {
      resetAuthBroadcastForTests()
      Object.defineProperty(globalThis, 'BroadcastChannel', {
        value: originalBC,
        configurable: true,
        writable: true
      })
    }
  })
})
