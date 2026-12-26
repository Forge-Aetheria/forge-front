import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'

import { executeGraphQL, GraphQLClientError } from './graphqlClient'
import {
  registerAuthHandlers,
  resetAuthCoordinatorForTests,
  subscribeSessionExpired,
  type RefreshOutcome
} from './authSessionCoordinator'
import type { AuthSession } from '../types/authTypes'

const originalFetch = globalThis.fetch
const originalWindow = (globalThis as { window?: unknown }).window
const originalLocalStorage = (globalThis as { localStorage?: unknown }).localStorage

const rotatedSession: AuthSession = {
  accessToken: 'new-access-token',
  refreshToken: '',
  tokenType: 'bearer',
  expiresIn: 3600,
  expiresAt: Math.floor(Date.now() / 1000) + 3600
}

function makeJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  })
}

function installBrowserShims(pathname = '/sales', search = '?tab=open', storedToken = 'expired-access-token'): void {
  const storage = new Map<string, string>()

  if (storedToken) {
    storage.set(
      'foundly_auth_session',
      JSON.stringify({
        accessToken: storedToken,
        refreshToken: '',
        tokenType: 'bearer',
        expiresIn: 3600,
        expiresAt: Math.floor(Date.now() / 1000) - 60
      })
    )
  }

  ;(globalThis as { window?: unknown }).window = {
    location: {
      pathname,
      search,
      assign: () => {}
    }
  }
  ;(globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => {
      storage.set(key, value)
    },
    removeItem: (key: string) => {
      storage.delete(key)
    }
  }
}

beforeEach(() => {
  installBrowserShims()
})

afterEach(() => {
  resetAuthCoordinatorForTests()
  globalThis.fetch = originalFetch

  if (originalWindow === undefined) {
    delete (globalThis as { window?: unknown }).window
  } else {
    ;(globalThis as { window?: unknown }).window = originalWindow
  }

  if (originalLocalStorage === undefined) {
    delete (globalThis as { localStorage?: unknown }).localStorage
  } else {
    ;(globalThis as { localStorage?: unknown }).localStorage = originalLocalStorage
  }
})

describe('executeGraphQL reactive session refresh (TICK-099)', () => {
  it('AC-001: coalesces 5 concurrent UNAUTHENTICATED failures into 1 refresh and replays all 5 once', async () => {
    let refreshCalls = 0
    const authHeadersSeen: string[] = []

    registerAuthHandlers({
      refresh: async () => {
        refreshCalls += 1
        await new Promise(resolve => setTimeout(resolve, 10))

        return { status: 'refreshed', session: rotatedSession }
      },
      clearSession: () => {}
    })

    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      const headers = (init?.headers ?? {}) as Record<string, string>
      const auth = headers['Authorization'] || ''
      const body = JSON.parse(String(init?.body ?? '{}')) as { variables?: { idx?: number } }

      authHeadersSeen.push(auth)

      if (auth === 'Bearer expired-access-token') {
        return makeJsonResponse({
          errors: [{ message: 'Token expirado', extensions: { code: 'UNAUTHENTICATED' } }]
        })
      }

      assert.equal(auth, 'Bearer new-access-token')

      return makeJsonResponse({ data: { ok: body.variables?.idx } })
    }) as typeof fetch

    const results = await Promise.all(
      [1, 2, 3, 4, 5].map(idx => executeGraphQL<{ ok: number }>('query Test { ok }', { idx }))
    )

    assert.equal(refreshCalls, 1)
    assert.deepEqual(
      results.map(r => r.ok),
      [1, 2, 3, 4, 5]
    )
    assert.equal(authHeadersSeen.filter(h => h === 'Bearer expired-access-token').length, 5)
    assert.equal(authHeadersSeen.filter(h => h === 'Bearer new-access-token').length, 5)
  })

  it('AC-002: refreshes and replays once on HTTP 401 response', async () => {
    let refreshCalls = 0
    let attempt = 0

    registerAuthHandlers({
      refresh: async () => {
        refreshCalls += 1

        return { status: 'refreshed', session: rotatedSession }
      },
      clearSession: () => {}
    })

    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      attempt += 1
      const headers = (init?.headers ?? {}) as Record<string, string>

      if (attempt === 1) {
        return makeJsonResponse({ error: 'Unauthorized' }, 401)
      }

      assert.equal(headers['Authorization'], 'Bearer new-access-token')

      return makeJsonResponse({ data: { ping: 'pong' } })
    }) as typeof fetch

    const data = await executeGraphQL<{ ping: string }>('query Ping { ping }')

    assert.equal(refreshCalls, 1)
    assert.equal(attempt, 2)
    assert.deepEqual(data, { ping: 'pong' })
  })

  it('AC-003: logs out cleanly and redirects once when refresh fails with unauthenticated (401)', async () => {
    let clearCalls = 0
    let expiredEvents = 0
    const navigated: string[] = []

    registerAuthHandlers({
      refresh: async (): Promise<RefreshOutcome> => ({ status: 'unauthenticated' }),
      clearSession: () => {
        clearCalls += 1
      },
      navigate: url => {
        navigated.push(url)
      }
    })

    subscribeSessionExpired(() => {
      expiredEvents += 1
    })

    globalThis.fetch = (async () =>
      makeJsonResponse({
        errors: [{ message: 'No autenticado', extensions: { code: 'UNAUTHENTICATED' } }]
      })) as typeof fetch

    await assert.rejects(
      () => executeGraphQL('query Protected { me { id } }'),
      (err: unknown) => err instanceof GraphQLClientError && err.code === 'UNAUTHENTICATED'
    )

    assert.equal(clearCalls, 1)
    assert.equal(expiredEvents, 1)
    assert.deepEqual(navigated, ['/login?redirectTo=%2Fsales%3Ftab%3Dopen'])
  })

  it('AC-004: stops after 1 retry when replayed request also returns UNAUTHENTICATED', async () => {
    let refreshCalls = 0
    let fetchCalls = 0
    let clearCalls = 0
    const navigated: string[] = []

    registerAuthHandlers({
      refresh: async () => {
        refreshCalls += 1

        return { status: 'refreshed', session: rotatedSession }
      },
      clearSession: () => {
        clearCalls += 1
      },
      navigate: url => {
        navigated.push(url)
      }
    })

    globalThis.fetch = (async () => {
      fetchCalls += 1

      return makeJsonResponse({
        errors: [{ message: 'Sesión revocada', extensions: { code: 'UNAUTHENTICATED' } }]
      })
    }) as typeof fetch

    await assert.rejects(
      () => executeGraphQL('query Protected { me { id } }'),
      (err: unknown) => err instanceof GraphQLClientError && err.code === 'UNAUTHENTICATED'
    )

    assert.equal(refreshCalls, 1)
    assert.equal(fetchCalls, 2)
    assert.equal(clearCalls, 1)
    assert.deepEqual(navigated, ['/login?redirectTo=%2Fsales%3Ftab%3Dopen'])
  })

  it('AC-005: bypasses refresh when token is null or skipAuthRefresh is true', async () => {
    let refreshCalls = 0
    let clearCalls = 0

    registerAuthHandlers({
      refresh: async () => {
        refreshCalls += 1

        return { status: 'refreshed', session: rotatedSession }
      },
      clearSession: () => {
        clearCalls += 1
      }
    })

    globalThis.fetch = (async () =>
      makeJsonResponse({
        errors: [{ message: 'Credenciales inválidas', extensions: { code: 'UNAUTHENTICATED' } }]
      })) as typeof fetch

    await assert.rejects(
      () => executeGraphQL('mutation SignIn { signIn { accessToken } }', undefined, { token: null }),
      (err: unknown) => err instanceof GraphQLClientError && err.code === 'UNAUTHENTICATED'
    )

    await assert.rejects(
      () => executeGraphQL('mutation SignOut { signOut }', undefined, { skipAuthRefresh: true }),
      (err: unknown) => err instanceof GraphQLClientError && err.code === 'UNAUTHENTICATED'
    )

    assert.equal(refreshCalls, 0)
    assert.equal(clearCalls, 0)
  })

  it('AC-006: preserves session state and does not redirect on transient 503/network refresh failure', async () => {
    let clearCalls = 0
    let expiredEvents = 0
    const navigated: string[] = []

    registerAuthHandlers({
      refresh: async (): Promise<RefreshOutcome> => ({
        status: 'transient_error',
        message: 'Upstream unavailable',
        code: 'HTTP_503'
      }),
      clearSession: () => {
        clearCalls += 1
      },
      navigate: url => {
        navigated.push(url)
      }
    })

    subscribeSessionExpired(() => {
      expiredEvents += 1
    })

    globalThis.fetch = (async () =>
      makeJsonResponse({
        errors: [{ message: 'Token expirado', extensions: { code: 'UNAUTHENTICATED' } }]
      })) as typeof fetch

    await assert.rejects(
      () => executeGraphQL('query Protected { me { id } }'),
      (err: unknown) => err instanceof GraphQLClientError && err.code === 'HTTP_503'
    )

    assert.equal(clearCalls, 0)
    assert.equal(expiredEvents, 0)
    assert.deepEqual(navigated, [])
  })

  it('TICK-112: translates and sanitizes GraphQL and network errors while preserving code and rawMessage', async () => {
    const originalConsoleError = console.error

    console.error = () => {}

    try {
      globalThis.fetch = (async () =>
        makeJsonResponse({
          errors: [
            {
              message: 'PrismaClientKnownRequestError: Unique constraint failed on the fields: (email)',
              extensions: { code: 'INTERNAL_SERVER_ERROR' }
            }
          ]
        })) as typeof fetch

      await assert.rejects(
        () => executeGraphQL('mutation CreateUser { createUser { id } }', undefined, { token: null }),
        (err: unknown) =>
          err instanceof GraphQLClientError &&
          err.code === 'INTERNAL_SERVER_ERROR' &&
          err.message === 'Error interno del servidor. Inténtalo de nuevo más tarde.' &&
          err.rawMessage?.includes('PrismaClientKnownRequestError') === true
      )

      globalThis.fetch = (async () =>
        makeJsonResponse({
          errors: [
            {
              message: 'email must be an email',
              extensions: { code: 'BAD_USER_INPUT', field: 'email' }
            }
          ]
        })) as typeof fetch

      await assert.rejects(
        () => executeGraphQL('mutation CreateUser { createUser { id } }', undefined, { token: null }),
        (err: unknown) =>
          err instanceof GraphQLClientError &&
          err.code === 'BAD_USER_INPUT' &&
          err.extensions?.field === 'email' &&
          err.message === 'El campo correo electrónico debe ser un correo electrónico válido.' &&
          err.rawMessage === 'email must be an email'
      )

      globalThis.fetch = (async () => {
        throw new TypeError('Failed to fetch')
      }) as typeof fetch

      await assert.rejects(
        () => executeGraphQL('query Ping { ping }', undefined, { token: null }),
        (err: unknown) =>
          err instanceof GraphQLClientError &&
          err.code === 'NETWORK_ERROR' &&
          err.message === 'No fue posible conectar con el servidor. Verifica tu conexión a internet.' &&
          err.rawMessage === 'Failed to fetch'
      )
    } finally {
      console.error = originalConsoleError
    }
  })
})
