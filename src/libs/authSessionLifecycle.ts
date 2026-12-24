import type { AuthSession, AuthenticatedUser } from '../types/authTypes'
import type { RefreshOutcome } from './authSessionCoordinator'
import type { AuthBroadcastEvent } from './authBroadcast'

export const REFRESH_LEAD_SECONDS = 60
export const MAX_TIMEOUT_MS = 2_147_483_647
export const TRANSIENT_RETRY_BASE_MS = 15_000
export const TRANSIENT_RETRY_MAX_MS = 30_000

export function computeProactiveDelayMs(
  expiresAt: number,
  nowMs: number,
  leadSeconds: number = REFRESH_LEAD_SECONDS
): { delayMs: number; clamped: boolean } {
  const targetMs = (expiresAt - leadSeconds) * 1000
  const rawDelayMs = targetMs - nowMs

  if (rawDelayMs <= 0) {
    return { delayMs: 0, clamped: false }
  }

  if (rawDelayMs > MAX_TIMEOUT_MS) {
    return { delayMs: MAX_TIMEOUT_MS, clamped: true }
  }

  return { delayMs: Math.floor(rawDelayMs), clamped: false }
}

export function isWithinRefreshWindow(
  expiresAt: number,
  nowMs: number,
  leadSeconds: number = REFRESH_LEAD_SECONDS
): boolean {
  if (!Number.isFinite(expiresAt) || expiresAt <= 0) {
    return false
  }

  const remainingSeconds = expiresAt - nowMs / 1000

  return remainingSeconds <= leadSeconds
}

export interface ResolveInitialSessionDeps {
  getStoredSession: () => AuthSession | null
  getStoredUser: () => AuthenticatedUser | null
  refreshSession: () => Promise<AuthSession | null>
  nowMs?: () => number
}

export interface ResolvedInitialSession {
  authenticated: boolean
  session: AuthSession | null
  user: AuthenticatedUser | null
}

/**
 * Resolves the initial session on `AuthProvider` mount (TICK-100 / REQ-E-001).
 * When an expired stored session is refreshed on mount, returns the rotated
 * session rather than the stale `storedSession`.
 */
export async function resolveInitialSession(deps: ResolveInitialSessionDeps): Promise<ResolvedInitialSession> {
  const storedSession = deps.getStoredSession()
  const storedUser = deps.getStoredUser()

  if (!storedSession) {
    return {
      authenticated: false,
      session: null,
      user: null
    }
  }

  const nowEpoch = Math.floor((deps.nowMs ? deps.nowMs() : Date.now()) / 1000)

  if (storedSession.expiresAt && storedSession.expiresAt < nowEpoch) {
    const refreshed = await deps.refreshSession()

    if (!refreshed) {
      return {
        authenticated: false,
        session: null,
        user: null
      }
    }

    return {
      authenticated: true,
      session: refreshed,
      user: storedUser
    }
  }

  return {
    authenticated: true,
    session: storedSession,
    user: storedUser
  }
}

export interface SessionLifecycleControllerDeps {
  requestRefresh: () => Promise<RefreshOutcome>
  getStoredSession: () => AuthSession | null
  onSessionUpdated: (session: AuthSession) => void
  onSessionExpired: () => void
  onRemoteSignOut: () => void
  isOnline?: () => boolean
  getVisibilityState?: () => DocumentVisibilityState
  nowMs?: () => number
  leadSeconds?: number
  retryBaseMs?: number
  retryMaxMs?: number
}

export interface SessionLifecycleController {
  syncSession: (session: AuthSession | null) => void
  handleVisibilityChange: () => void
  handleOnline: () => void
  handleRemoteEvent: (event: AuthBroadcastEvent) => void
  stop: () => void
}

export function createSessionLifecycleController(
  deps: SessionLifecycleControllerDeps
): SessionLifecycleController {
  const leadSeconds = deps.leadSeconds ?? REFRESH_LEAD_SECONDS
  const retryBaseMs = deps.retryBaseMs ?? TRANSIENT_RETRY_BASE_MS
  const retryMaxMs = deps.retryMaxMs ?? TRANSIENT_RETRY_MAX_MS
  const getNowMs = deps.nowMs ?? (() => Date.now())

  const checkOnline =
    deps.isOnline ??
    (() => (typeof navigator === 'undefined' ? true : navigator.onLine !== false))

  const getVisibility =
    deps.getVisibilityState ??
    (() => (typeof document === 'undefined' ? 'visible' : document.visibilityState))

  let currentSession: AuthSession | null = null
  let proactiveTimer: ReturnType<typeof setTimeout> | null = null
  let retryTimer: ReturnType<typeof setTimeout> | null = null
  let transientFailures = 0
  let stopped = false
  let refreshInProgress = false

  const clearProactiveTimer = () => {
    if (proactiveTimer !== null) {
      clearTimeout(proactiveTimer)
      proactiveTimer = null
    }
  }

  const clearRetryTimer = () => {
    if (retryTimer !== null) {
      clearTimeout(retryTimer)
      retryTimer = null
    }
  }

  const clearAllTimers = () => {
    clearProactiveTimer()
    clearRetryTimer()
  }

  const scheduleForSession = (session: AuthSession | null) => {
    clearProactiveTimer()

    if (stopped || !session || !Number.isFinite(session.expiresAt) || session.expiresAt <= 0) {
      return
    }

    const { delayMs, clamped } = computeProactiveDelayMs(session.expiresAt, getNowMs(), leadSeconds)

    proactiveTimer = setTimeout(() => {
      proactiveTimer = null

      if (stopped || !currentSession) {
        return
      }

      if (clamped && !isWithinRefreshWindow(currentSession.expiresAt, getNowMs(), leadSeconds)) {
        scheduleForSession(currentSession)

        return
      }

      void triggerRefreshIfNeeded()
    }, delayMs)
  }

  const scheduleTransientRetry = () => {
    clearRetryTimer()

    if (stopped || !currentSession) {
      return
    }

    const nowMs = getNowMs()

    // Programar reintento acotado mientras expiresAt siga en el futuro
    if (currentSession.expiresAt * 1000 <= nowMs) {
      return
    }

    const delayMs = Math.min(retryBaseMs * Math.pow(2, Math.max(0, transientFailures - 1)), retryMaxMs)

    retryTimer = setTimeout(() => {
      retryTimer = null

      if (stopped || !currentSession) {
        return
      }

      void triggerRefreshIfNeeded()
    }, delayMs)
  }

  const triggerRefreshIfNeeded = async () => {
    if (stopped || !currentSession || refreshInProgress) {
      return
    }

    if (!checkOnline()) {
      return
    }

    const nowMs = getNowMs()
    const latestStored = deps.getStoredSession()

    if (
      latestStored &&
      Number.isFinite(latestStored.expiresAt) &&
      latestStored.expiresAt > currentSession.expiresAt &&
      !isWithinRefreshWindow(latestStored.expiresAt, nowMs, leadSeconds)
    ) {
      currentSession = latestStored
      transientFailures = 0
      clearRetryTimer()
      deps.onSessionUpdated(latestStored)
      scheduleForSession(latestStored)

      return
    }

    if (!isWithinRefreshWindow(currentSession.expiresAt, nowMs, leadSeconds)) {
      scheduleForSession(currentSession)

      return
    }

    refreshInProgress = true

    try {
      const outcome = await deps.requestRefresh()

      if (stopped) {
        return
      }

      if (outcome.status === 'refreshed') {
        transientFailures = 0
        clearRetryTimer()
        currentSession = outcome.session
        deps.onSessionUpdated(outcome.session)
        scheduleForSession(outcome.session)

        return
      }

      if (outcome.status === 'unauthenticated') {
        transientFailures = 0
        currentSession = null
        clearAllTimers()
        deps.onSessionExpired()

        return
      }

      transientFailures += 1
      scheduleTransientRetry()
    } finally {
      refreshInProgress = false
    }
  }

  return {
    syncSession(session: AuthSession | null) {
      stopped = false

      const previousExpiresAt = currentSession?.expiresAt ?? null

      currentSession = session

      if (!session) {
        transientFailures = 0
        clearAllTimers()

        return
      }

      if (previousExpiresAt !== session.expiresAt || proactiveTimer === null) {
        transientFailures = 0
        clearRetryTimer()
        scheduleForSession(session)
      }
    },

    handleVisibilityChange() {
      if (stopped || !currentSession) {
        return
      }

      if (getVisibility() !== 'visible') {
        return
      }

      if (!checkOnline()) {
        return
      }

      if (isWithinRefreshWindow(currentSession.expiresAt, getNowMs(), leadSeconds)) {
        void triggerRefreshIfNeeded()
      }
    },

    handleOnline() {
      if (stopped || !currentSession) {
        return
      }

      clearRetryTimer()

      if (isWithinRefreshWindow(currentSession.expiresAt, getNowMs(), leadSeconds)) {
        void triggerRefreshIfNeeded()
      }
    },

    handleRemoteEvent(event: AuthBroadcastEvent) {
      if (stopped) {
        return
      }

      if (event.type === 'SESSION_SIGNED_OUT') {
        currentSession = null
        transientFailures = 0
        clearAllTimers()
        deps.onRemoteSignOut()

        return
      }

      if (event.type === 'SESSION_REFRESHED') {
        if (!currentSession) {
          return
        }

        const latestStored = deps.getStoredSession()

        const nextSession: AuthSession =
          latestStored && latestStored.expiresAt >= event.expiresAt
            ? latestStored
            : {
                ...currentSession,
                expiresAt: event.expiresAt,
                expiresIn: event.expiresIn
              }

        transientFailures = 0
        clearRetryTimer()
        currentSession = nextSession
        deps.onSessionUpdated(nextSession)
        scheduleForSession(nextSession)
      }
    },

    stop() {
      stopped = true
      currentSession = null
      transientFailures = 0
      clearAllTimers()
    }
  }
}
