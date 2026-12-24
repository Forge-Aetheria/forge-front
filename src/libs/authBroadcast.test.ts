import { describe, it, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'

import {
  AUTH_BROADCAST_CHANNEL_NAME,
  AUTH_REFRESH_LEASE_STORAGE_KEY,
  AUTH_REFRESH_LOCK_NAME,
  AUTH_SYNC_STORAGE_KEY,
  CrossTabRefreshLockError,
  broadcastSessionRefreshed,
  broadcastSessionSignedOut,
  getAuthTabSenderId,
  resetAuthBroadcastForTests,
  subscribeAuthBroadcast,
  withCrossTabRefreshLock,
  type AuthBroadcastEvent
} from './authBroadcast'

class FakeBroadcastChannel {
  static instances = new Set<FakeBroadcastChannel>()

  readonly name: string
  onmessage: ((event: MessageEvent<unknown>) => void) | null = null

  constructor(name: string) {
    this.name = name
    FakeBroadcastChannel.instances.add(this)
  }

  postMessage(data: unknown): void {
    for (const peer of FakeBroadcastChannel.instances) {
      if (peer !== this && peer.name === this.name && peer.onmessage) {
        peer.onmessage({ data } as MessageEvent<unknown>)
      }
    }
  }

  close(): void {
    FakeBroadcastChannel.instances.delete(this)
  }
}

class MemoryStorage {
  private readonly store = new Map<string, string>()

  getItem(key: string): string | null {
    return this.store.has(key) ? this.store.get(key)! : null
  }

  setItem(key: string, value: string): void {
    this.store.set(key, value)
  }

  removeItem(key: string): void {
    this.store.delete(key)
  }

  clear(): void {
    this.store.clear()
  }
}

const originalBroadcastChannel = globalThis.BroadcastChannel
const originalLocalStorage = globalThis.localStorage
const originalWindow = globalThis.window
const originalNavigator = globalThis.navigator

function restoreGlobals() {
  Object.defineProperty(globalThis, 'BroadcastChannel', {
    value: originalBroadcastChannel,
    configurable: true,
    writable: true
  })
  Object.defineProperty(globalThis, 'localStorage', {
    value: originalLocalStorage,
    configurable: true,
    writable: true
  })
  Object.defineProperty(globalThis, 'window', {
    value: originalWindow,
    configurable: true,
    writable: true
  })
  Object.defineProperty(globalThis, 'navigator', {
    value: originalNavigator,
    configurable: true,
    writable: true
  })
}

describe('authBroadcast (TICK-100)', () => {
  beforeEach(() => {
    FakeBroadcastChannel.instances.clear()
    restoreGlobals()
    resetAuthBroadcastForTests('tab-A')
  })

  afterEach(() => {
    resetAuthBroadcastForTests()
    FakeBroadcastChannel.instances.clear()
    restoreGlobals()
  })

  it('publishes token-free SESSION_REFRESHED and SESSION_SIGNED_OUT via BroadcastChannel and ignores self-echo', () => {
    Object.defineProperty(globalThis, 'BroadcastChannel', {
      value: FakeBroadcastChannel,
      configurable: true,
      writable: true
    })

    const peer = new FakeBroadcastChannel(AUTH_BROADCAST_CHANNEL_NAME)
    const peerReceived: unknown[] = []

    peer.onmessage = ev => peerReceived.push(ev.data)

    const localReceived: AuthBroadcastEvent[] = []
    const unsubscribe = subscribeAuthBroadcast(ev => localReceived.push(ev))

    broadcastSessionRefreshed({ expiresAt: 1_900_000_000, expiresIn: 3600 })
    broadcastSessionSignedOut('sign_out')

    assert.equal(peerReceived.length, 2)
    assert.equal(localReceived.length, 0)

    const refreshMsg = peerReceived[0] as Record<string, unknown>

    assert.equal(refreshMsg.type, 'SESSION_REFRESHED')
    assert.equal(refreshMsg.expiresAt, 1_900_000_000)
    assert.equal(refreshMsg.expiresIn, 3600)
    assert.equal('accessToken' in refreshMsg, false)
    assert.equal('refreshToken' in refreshMsg, false)

    const signOutMsg = peerReceived[1] as Record<string, unknown>

    assert.equal(signOutMsg.type, 'SESSION_SIGNED_OUT')
    assert.equal(signOutMsg.reason, 'sign_out')

    // Self-sender message posted by peer is ignored
    peer.postMessage({
      type: 'SESSION_SIGNED_OUT',
      reason: 'sign_out',
      senderId: getAuthTabSenderId(),
      timestamp: Date.now()
    })
    assert.equal(localReceived.length, 0)

    // Remote sender message is delivered once and deduplicated
    const remoteTimestamp = Date.now() + 10

    peer.postMessage({
      type: 'SESSION_REFRESHED',
      expiresAt: 1_900_003_600,
      expiresIn: 3600,
      senderId: 'tab-B',
      timestamp: remoteTimestamp
    })
    peer.postMessage({
      type: 'SESSION_REFRESHED',
      expiresAt: 1_900_003_600,
      expiresIn: 3600,
      senderId: 'tab-B',
      timestamp: remoteTimestamp
    })

    assert.equal(localReceived.length, 1)
    assert.equal(localReceived[0].type, 'SESSION_REFRESHED')

    unsubscribe()
    peer.close()
  })

  it('falls back to window storage events when BroadcastChannel is unavailable', () => {
    const storage = new MemoryStorage()
    const storageListeners = new Set<(ev: StorageEvent) => void>()

    Object.defineProperty(globalThis, 'BroadcastChannel', {
      value: undefined,
      configurable: true,
      writable: true
    })
    Object.defineProperty(globalThis, 'localStorage', {
      value: storage,
      configurable: true,
      writable: true
    })
    Object.defineProperty(globalThis, 'window', {
      value: {
        addEventListener: (type: string, fn: (ev: StorageEvent) => void) => {
          if (type === 'storage') storageListeners.add(fn)
        },
        removeEventListener: (type: string, fn: (ev: StorageEvent) => void) => {
          if (type === 'storage') storageListeners.delete(fn)
        }
      },
      configurable: true,
      writable: true
    })

    const received: AuthBroadcastEvent[] = []
    const unsubscribe = subscribeAuthBroadcast(ev => received.push(ev))

    broadcastSessionSignedOut('session_expired')

    const rawWritten = storage.getItem(AUTH_SYNC_STORAGE_KEY)

    assert.ok(rawWritten)
    const parsedWritten = JSON.parse(rawWritten)

    assert.equal(parsedWritten.type, 'SESSION_SIGNED_OUT')
    assert.equal(parsedWritten.reason, 'session_expired')
    assert.equal('accessToken' in parsedWritten, false)

    // Simulate remote storage event from Tab B
    const remotePayload = JSON.stringify({
      type: 'SESSION_SIGNED_OUT',
      reason: 'sign_out',
      senderId: 'tab-B',
      timestamp: Date.now() + 20
    })

    for (const listener of storageListeners) {
      listener({
        key: AUTH_SYNC_STORAGE_KEY,
        newValue: remotePayload,
        oldValue: null
      } as StorageEvent)
    }

    assert.equal(received.length, 1)
    assert.equal(received[0].type, 'SESSION_SIGNED_OUT')

    unsubscribe()
  })

  it('uses navigator.locks when available to serialize cross-tab refresh work', async () => {
    const lockNames: string[] = []

    Object.defineProperty(globalThis, 'navigator', {
      value: {
        locks: {
          request: async <T,>(name: string, cb: () => Promise<T> | T): Promise<T> => {
            lockNames.push(name)

            return await cb()
          }
        }
      },
      configurable: true,
      writable: true
    })

    const result = await withCrossTabRefreshLock(async () => 'rotated')

    assert.equal(result, 'rotated')
    assert.deepEqual(lockNames, [AUTH_REFRESH_LOCK_NAME])
  })

  it('falls back to localStorage lease when navigator.locks is unavailable and releases lease in finally', async () => {
    const storage = new MemoryStorage()

    Object.defineProperty(globalThis, 'navigator', {
      value: {},
      configurable: true,
      writable: true
    })
    Object.defineProperty(globalThis, 'localStorage', {
      value: storage,
      configurable: true,
      writable: true
    })

    let leaseObservedInsideTask: string | null = null

    await withCrossTabRefreshLock(async () => {
      leaseObservedInsideTask = storage.getItem(AUTH_REFRESH_LEASE_STORAGE_KEY)
    })

    assert.ok(leaseObservedInsideTask)
    assert.equal(storage.getItem(AUTH_REFRESH_LEASE_STORAGE_KEY), null)
  })

  it('does not renew or release another tab’s lease when the wait expires without Web Locks', async ({ mock }) => {
    const storage = new MemoryStorage()
    const now = 1_700_000_000_000

    Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true })
    Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true })
    mock.timers.enable({ apis: ['Date', 'setTimeout'], now })

    const siblingLease = JSON.stringify({ owner: 'tab-B', expiresAt: now + 8_000 })

    storage.setItem(AUTH_REFRESH_LEASE_STORAGE_KEY, siblingLease)

    const refresh = mock.fn(async () => 'rotated')
    const outcome = assert.rejects(withCrossTabRefreshLock(refresh), CrossTabRefreshLockError)

    mock.timers.tick(4_000)
    await outcome

    assert.equal(refresh.mock.callCount(), 0)
    assert.equal(storage.getItem(AUTH_REFRESH_LEASE_STORAGE_KEY), siblingLease)

    storage.removeItem(AUTH_REFRESH_LEASE_STORAGE_KEY)

    const nextAttempt = withCrossTabRefreshLock(refresh)

    mock.timers.tick(50)

    assert.equal(await nextAttempt, 'rotated')
    assert.equal(refresh.mock.callCount(), 1)
  })
})
