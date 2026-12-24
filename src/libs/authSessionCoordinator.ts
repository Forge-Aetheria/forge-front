import type { AuthSession } from '../types/authTypes'
import { sanitizeRedirectPath } from '../utils/redirect'
import { broadcastSessionSignedOut } from './authBroadcast'

export type RefreshOutcome =
  | { status: 'refreshed'; session: AuthSession }
  | { status: 'unauthenticated' }
  | { status: 'transient_error'; message: string; code: string }

export interface AuthCoordinatorHandlers {
  refresh: () => Promise<RefreshOutcome>
  clearSession: () => void
  navigate?: (url: string) => void
}

export type SessionExpiredListener = () => void
export type SessionRefreshedListener = (session: AuthSession) => void

export const PUBLIC_AUTH_PATHS = [
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/verify-email'
] as const

const EXPIRATION_COOLDOWN_MS = 1000

let registeredHandlers: AuthCoordinatorHandlers | null = null
let inFlightRefresh: Promise<RefreshOutcome> | null = null
let isHandlingExpiration = false
let expirationCooldownTimer: ReturnType<typeof setTimeout> | null = null
const sessionExpiredListeners = new Set<SessionExpiredListener>()
const sessionRefreshedListeners = new Set<SessionRefreshedListener>()

export function isPublicAuthPath(pathname: string): boolean {
  return PUBLIC_AUTH_PATHS.some(path => pathname === path || pathname.startsWith(`${path}/`))
}

export function buildSessionExpiredLoginUrl(currentPathWithSearch: string | null | undefined): string {
  const safeTarget = sanitizeRedirectPath(currentPathWithSearch, '')

  if (!safeTarget || safeTarget === '/' || isPublicAuthPath(safeTarget.split('?')[0] || '')) {
    return '/login'
  }

  return `/login?redirectTo=${encodeURIComponent(safeTarget)}`
}

export function registerAuthHandlers(handlers: AuthCoordinatorHandlers): void {
  registeredHandlers = handlers
}

export function hasRegisteredAuthHandlers(): boolean {
  return registeredHandlers !== null
}

export function subscribeSessionExpired(listener: SessionExpiredListener): () => void {
  sessionExpiredListeners.add(listener)

  return () => {
    sessionExpiredListeners.delete(listener)
  }
}

export function subscribeSessionRefreshed(listener: SessionRefreshedListener): () => void {
  sessionRefreshedListeners.add(listener)

  return () => {
    sessionRefreshedListeners.delete(listener)
  }
}

export function resetSessionExpirationGuard(): void {
  isHandlingExpiration = false

  if (expirationCooldownTimer !== null) {
    clearTimeout(expirationCooldownTimer)
    expirationCooldownTimer = null
  }
}

/**
 * Single-flight refresh coordinator (TICK-099): coalesces concurrent
 * UNAUTHENTICATED / HTTP 401 refresh attempts into a single in-flight call
 * so Supabase refresh-token rotation never triggers reuse revocation.
 */
export function requestSessionRefresh(): Promise<RefreshOutcome> {
  if (inFlightRefresh) {
    return inFlightRefresh
  }

  if (!registeredHandlers) {
    return Promise.resolve({ status: 'unauthenticated' })
  }

  const refreshFn = registeredHandlers.refresh

  const promise = Promise.resolve()
    .then(() => refreshFn())
    .then(outcome => {
      if (outcome.status === 'refreshed') {
        for (const listener of sessionRefreshedListeners) {
          try {
            listener(outcome.session)
          } catch {
            // Aislar errores por listener
          }
        }
      }

      return outcome
    })
    .catch((err: unknown): RefreshOutcome => {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Error inesperado al renovar la sesión'

      return {
        status: 'transient_error',
        message,
        code: 'NETWORK_ERROR'
      }
    })
    .finally(() => {
      inFlightRefresh = null
    })

  inFlightRefresh = promise

  return promise
}

/**
 * Idempotent session-expired handler (TICK-099): clears storage/cookies,
 * notifies subscribed React contexts, and redirects once to a sanitized
 * `/login?redirectTo=...` URL unless already on a public auth route.
 */
export function notifySessionExpired(): void {
  if (isHandlingExpiration) {
    return
  }

  isHandlingExpiration = true

  if (expirationCooldownTimer !== null) {
    clearTimeout(expirationCooldownTimer)
  }

  expirationCooldownTimer = setTimeout(() => {
    isHandlingExpiration = false
    expirationCooldownTimer = null
  }, EXPIRATION_COOLDOWN_MS)

  if (
    typeof expirationCooldownTimer === 'object' &&
    expirationCooldownTimer !== null &&
    'unref' in expirationCooldownTimer &&
    typeof expirationCooldownTimer.unref === 'function'
  ) {
    expirationCooldownTimer.unref()
  }

  try {
    registeredHandlers?.clearSession()
  } catch {
    // No interrumpir limpieza de listeners ni redirección si clearSession falla
  }

  try {
    broadcastSessionSignedOut('session_expired')
  } catch {
    // No interrumpir notificación local si el broadcast falla
  }

  for (const listener of sessionExpiredListeners) {
    try {
      listener()
    } catch {
      // Aislar errores por listener
    }
  }

  if (typeof window === 'undefined') {
    return
  }

  const pathname = window.location?.pathname || ''

  if (isPublicAuthPath(pathname)) {
    return
  }

  const search = window.location?.search || ''
  const loginUrl = buildSessionExpiredLoginUrl(`${pathname}${search}`)

  if (registeredHandlers?.navigate) {
    registeredHandlers.navigate(loginUrl)
  } else if (typeof window.location?.assign === 'function') {
    window.location.assign(loginUrl)
  }
}

export function resetAuthCoordinatorForTests(): void {
  registeredHandlers = null
  inFlightRefresh = null
  sessionExpiredListeners.clear()
  sessionRefreshedListeners.clear()
  resetSessionExpirationGuard()
}
