import assert from 'node:assert/strict'
import { it } from 'node:test'

import { authService } from './authService'

it('finishes an in-flight cookie rotation before logout and skips refreshes queued behind logout', async ({ mock }) => {
  const globals = ['window', 'navigator', 'localStorage', 'document'] as const
  const originalGlobals = globals.map(name => Object.getOwnPropertyDescriptor(globalThis, name))
  const originalMockMode = process.env.NEXT_PUBLIC_ENABLE_E2E_MOCKS
  const storage = new Map<string, string>()
  const calls: string[] = []
  const refreshStarted = Promise.withResolvers<void>()
  const releaseRefresh = Promise.withResolvers<void>()
  const cookieDeletionStarted = Promise.withResolvers<void>()
  const releaseCookieDeletion = Promise.withResolvers<void>()
  let cookie = 'first-session'
  let lockQueue = Promise.resolve()

  const fakeGlobals = {
    window: { location: { protocol: 'http:' } },
    navigator: {
      locks: {
        request<T>(_name: string, callback: () => Promise<T>): Promise<T> {
          const running = lockQueue.then(callback)

          lockQueue = running.then(() => {}, () => {})

          return running
        }
      }
    },
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key)
    },
    document: { cookie: '' }
  }

  try {
    for (const name of globals) {
      Object.defineProperty(globalThis, name, { value: fakeGlobals[name], configurable: true })
    }

    process.env.NEXT_PUBLIC_ENABLE_E2E_MOCKS = 'false'
    authService.saveSession({
      accessToken: 'first-session',
      refreshToken: '',
      expiresAt: Math.floor(Date.now() / 1000) + 30,
      expiresIn: 30,
      tokenType: 'Bearer'
    }, { skipCookieSync: true })

    mock.method(globalThis, 'fetch', async (input: string, options?: RequestInit) => {
      if (input === '/api/auth/refresh') {
        calls.push('refresh started')
        refreshStarted.resolve()
        await releaseRefresh.promise
        cookie = 'rotated-session'
        calls.push('refresh finished')

        return Response.json({
          accessToken: cookie,
          expiresAt: Math.floor(Date.now() / 1000) + 3600,
          expiresIn: 3600,
          tokenType: 'Bearer'
        })
      }

      if (input === '/api/auth/session' && options?.method === 'DELETE') {
        calls.push('deleting cookies')
        cookieDeletionStarted.resolve()
        await releaseCookieDeletion.promise
        cookie = ''

        return new Response(null, { status: 204 })
      }

      assert.match(String(options?.body), /signOut/)
      calls.push('logout')

      return Response.json({ data: { signOut: true } })
    })

    const refreshing = authService.refreshSessionWithOutcome()

    await refreshStarted.promise

    const signingOut = authService.signOut()
    const queuedRefresh = authService.refreshSessionWithOutcome()
    const logoutFinished = mock.fn()

    void signingOut.then(logoutFinished)
    await Promise.resolve()
    assert.deepEqual(calls, ['refresh started'])

    releaseRefresh.resolve()
    assert.equal((await refreshing).status, 'refreshed')
    await cookieDeletionStarted.promise
    assert.equal(logoutFinished.mock.callCount(), 0)
    assert.equal(authService.getStoredSession()?.accessToken, 'rotated-session')

    releaseCookieDeletion.resolve()
    await signingOut
    assert.equal((await queuedRefresh).status, 'transient_error')
    assert.equal(authService.getStoredSession(), null)
    assert.equal(cookie, '')
    assert.deepEqual(calls, ['refresh started', 'refresh finished', 'logout', 'deleting cookies'])
  } finally {
    releaseRefresh.resolve()
    releaseCookieDeletion.resolve()

    for (const [index, name] of globals.entries()) {
      const descriptor = originalGlobals[index]

      if (descriptor) {
        Object.defineProperty(globalThis, name, descriptor)
      } else {
        Reflect.deleteProperty(globalThis, name)
      }
    }

    if (originalMockMode === undefined) {
      delete process.env.NEXT_PUBLIC_ENABLE_E2E_MOCKS
    } else {
      process.env.NEXT_PUBLIC_ENABLE_E2E_MOCKS = originalMockMode
    }
  }
})
