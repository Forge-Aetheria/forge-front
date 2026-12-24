export const AUTH_BROADCAST_CHANNEL_NAME = 'foundly_auth'
export const AUTH_SYNC_STORAGE_KEY = 'foundly_auth_sync_event'
export const AUTH_SESSION_STORAGE_KEY = 'foundly_auth_session'
export const AUTH_REFRESH_LOCK_NAME = 'foundly_auth_refresh_lock'
export const AUTH_REFRESH_LEASE_STORAGE_KEY = 'foundly_auth_refresh_lock_lease'

const REFRESH_LEASE_TTL_MS = 30_000
const REFRESH_LEASE_POLL_MS = 50
const REFRESH_LEASE_MAX_WAIT_MS = 4_000

export class CrossTabRefreshLockError extends Error {
  constructor() {
    super('No fue posible adquirir el bloqueo de renovación de sesión.')
  }
}

export type AuthBroadcastEvent =
  | {
      type: 'SESSION_REFRESHED'
      expiresAt: number
      expiresIn: number
      senderId: string
      timestamp: number
    }
  | {
      type: 'SESSION_SIGNED_OUT'
      reason: 'sign_out' | 'session_expired'
      senderId: string
      timestamp: number
    }

export type AuthBroadcastListener = (event: AuthBroadcastEvent) => void

type WebLocksLike = {
  request: <T>(name: string, callback: () => Promise<T> | T) => Promise<T>
}

let tabSenderId = createSenderId()
let sharedChannel: BroadcastChannel | null = null
const listeners = new Set<AuthBroadcastListener>()
let storageListenerAttached = false
const seenEventKeys = new Set<string>()
let lastBroadcastTimestamp = 0

function createSenderId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }

  return `tab_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
}

function nextTimestamp(): number {
  const now = Date.now()

  lastBroadcastTimestamp = now > lastBroadcastTimestamp ? now : lastBroadcastTimestamp + 1

  return lastBroadcastTimestamp
}

export function getAuthTabSenderId(): string {
  return tabSenderId
}

function isValidBroadcastEvent(value: unknown): value is AuthBroadcastEvent {
  if (!value || typeof value !== 'object') {
    return false
  }

  const candidate = value as Record<string, unknown>

  if (typeof candidate.senderId !== 'string' || typeof candidate.timestamp !== 'number') {
    return false
  }

  if (candidate.type === 'SESSION_REFRESHED') {
    return (
      typeof candidate.expiresAt === 'number' &&
      Number.isFinite(candidate.expiresAt) &&
      typeof candidate.expiresIn === 'number' &&
      Number.isFinite(candidate.expiresIn)
    )
  }

  if (candidate.type === 'SESSION_SIGNED_OUT') {
    return candidate.reason === 'sign_out' || candidate.reason === 'session_expired'
  }

  return false
}

function dispatchIncomingEvent(event: AuthBroadcastEvent): void {
  if (event.senderId === tabSenderId) {
    return
  }

  const dedupeKey = `${event.senderId}:${event.timestamp}:${event.type}`

  if (seenEventKeys.has(dedupeKey)) {
    return
  }

  seenEventKeys.add(dedupeKey)

  if (seenEventKeys.size > 100) {
    const oldestKey = seenEventKeys.values().next().value

    if (oldestKey) {
      seenEventKeys.delete(oldestKey)
    }
  }

  for (const listener of listeners) {
    try {
      listener(event)
    } catch {
      // Aislar errores por listener
    }
  }
}

function handleStorageEvent(event: StorageEvent): void {
  if (event.key === AUTH_SYNC_STORAGE_KEY && event.newValue) {
    try {
      const parsed: unknown = JSON.parse(event.newValue)

      if (isValidBroadcastEvent(parsed)) {
        dispatchIncomingEvent(parsed)
      }
    } catch {
      // Ignorar payloads malformados
    }

    return
  }

  // Fallback adicional: si otra pestaña eliminó la sesión del storage sin canal activo
  if (event.key === AUTH_SESSION_STORAGE_KEY && event.oldValue && event.newValue === null) {
    dispatchIncomingEvent({
      type: 'SESSION_SIGNED_OUT',
      reason: 'sign_out',
      senderId: 'storage_session_removed',
      timestamp: Date.now()
    })
  }
}

function ensureChannel(): BroadcastChannel | null {
  if (sharedChannel) {
    return sharedChannel
  }

  if (typeof BroadcastChannel === 'undefined') {
    return null
  }

  try {
    const channel = new BroadcastChannel(AUTH_BROADCAST_CHANNEL_NAME)

    channel.onmessage = (messageEvent: MessageEvent<unknown>) => {
      if (isValidBroadcastEvent(messageEvent.data)) {
        dispatchIncomingEvent(messageEvent.data)
      }
    }

    const unrefable = channel as BroadcastChannel & { unref?: () => void }

    if (typeof unrefable.unref === 'function') {
      unrefable.unref()
    }

    sharedChannel = channel

    return sharedChannel
  } catch {
    return null
  }
}

function ensureStorageListener(): void {
  if (storageListenerAttached || typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
    return
  }

  window.addEventListener('storage', handleStorageEvent)
  storageListenerAttached = true
}

function publishEvent(event: AuthBroadcastEvent): void {
  const channel = ensureChannel()

  if (channel) {
    try {
      channel.postMessage(event)

      return
    } catch {
      // Continuar al fallback de storage si postMessage falla
    }
  }

  if (typeof localStorage === 'undefined') {
    return
  }

  try {
    localStorage.setItem(AUTH_SYNC_STORAGE_KEY, JSON.stringify(event))
  } catch {
    // Ignorar errores de cuota o privacidad de storage
  }
}

export function broadcastSessionRefreshed(metadata: { expiresAt: number; expiresIn: number }): void {
  if (!Number.isFinite(metadata.expiresAt) || !Number.isFinite(metadata.expiresIn)) {
    return
  }

  publishEvent({
    type: 'SESSION_REFRESHED',
    expiresAt: metadata.expiresAt,
    expiresIn: metadata.expiresIn,
    senderId: tabSenderId,
    timestamp: nextTimestamp()
  })
}

export function broadcastSessionSignedOut(reason: 'sign_out' | 'session_expired' = 'sign_out'): void {
  publishEvent({
    type: 'SESSION_SIGNED_OUT',
    reason,
    senderId: tabSenderId,
    timestamp: nextTimestamp()
  })
}

export function subscribeAuthBroadcast(listener: AuthBroadcastListener): () => void {
  listeners.add(listener)
  ensureChannel()
  ensureStorageListener()

  return () => {
    listeners.delete(listener)
  }
}

function getWebLocks(): WebLocksLike | null {
  if (typeof navigator === 'undefined') {
    return null
  }

  const navWithLocks = navigator as Navigator & { locks?: WebLocksLike }

  if (navWithLocks.locks && typeof navWithLocks.locks.request === 'function') {
    return navWithLocks.locks
  }

  return null
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => {
    setTimeout(resolve, ms)
  })
}

function readActiveLease(): { owner: string; expiresAt: number } | null {
  if (typeof localStorage === 'undefined') {
    return null
  }

  try {
    const raw = localStorage.getItem(AUTH_REFRESH_LEASE_STORAGE_KEY)

    if (!raw) {
      return null
    }

    const parsed = JSON.parse(raw) as { owner?: unknown; expiresAt?: unknown }

    if (typeof parsed.owner === 'string' && typeof parsed.expiresAt === 'number') {
      return { owner: parsed.owner, expiresAt: parsed.expiresAt }
    }

    return null
  } catch {
    return null
  }
}

/**
 * Serializes cross-tab refresh attempts via Web Locks (`navigator.locks`) when
 * available, falling back to a short-lived `localStorage` lease so concurrent
 * tabs do not submit the same Supabase refresh token simultaneously.
 */
export async function withCrossTabRefreshLock<T>(
  task: () => Promise<T>,
  { waitForLeaseExpiration = false }: { waitForLeaseExpiration?: boolean } = {}
): Promise<T> {
  const webLocks = getWebLocks()

  if (webLocks) {
    return webLocks.request(AUTH_REFRESH_LOCK_NAME, () => task())
  }

  if (typeof localStorage === 'undefined') {
    if (typeof window === 'undefined') {
      return task()
    }

    throw new CrossTabRefreshLockError()
  }

  const leaseOwner = `${tabSenderId}:${nextTimestamp()}`
  const waitMs = waitForLeaseExpiration ? REFRESH_LEASE_TTL_MS + REFRESH_LEASE_MAX_WAIT_MS : REFRESH_LEASE_MAX_WAIT_MS
  const deadline = Date.now() + waitMs

  while (Date.now() < deadline) {
    const activeLease = readActiveLease()

    if (!activeLease || activeLease.expiresAt <= Date.now()) {
      try {
        localStorage.setItem(
          AUTH_REFRESH_LEASE_STORAGE_KEY,
          JSON.stringify({
            owner: leaseOwner,
            expiresAt: Date.now() + REFRESH_LEASE_TTL_MS
          })
        )
      } catch {
        throw new CrossTabRefreshLockError()
      }

      // Give another tab that read the same vacant lease time to publish its claim.
      await sleep(REFRESH_LEASE_POLL_MS)

      const confirmed = readActiveLease()

      if (confirmed?.owner === leaseOwner && confirmed.expiresAt > Date.now()) {
        try {
          return await task()
        } finally {
          try {
            if (readActiveLease()?.owner === leaseOwner) {
              localStorage.removeItem(AUTH_REFRESH_LEASE_STORAGE_KEY)
            }
          } catch {
            // The lease expires if storage becomes unavailable during cleanup.
          }
        }
      }
    }

    await sleep(REFRESH_LEASE_POLL_MS)
  }

  throw new CrossTabRefreshLockError()
}

export function resetAuthBroadcastForTests(customSenderId?: string): void {
  if (sharedChannel) {
    try {
      sharedChannel.close()
    } catch {
      // Ignorar errores de cierre en tests
    }

    sharedChannel = null
  }

  if (storageListenerAttached && typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
    window.removeEventListener('storage', handleStorageEvent)
  }

  storageListenerAttached = false
  listeners.clear()
  seenEventKeys.clear()
  lastBroadcastTimestamp = 0
  tabSenderId = customSenderId || createSenderId()
}
