import { getTenantInitials } from './tenantAvatar'

/**
 * Single source of truth for the authenticated user's visual identity.
 *
 * Rule: `ADMIN`/`OWNER` (normalized, uppercase) use the tenant logo; every
 * other role uses the user's personal avatar. Fallbacks never cross scopes:
 * an owner without a logo falls back to tenant initials, and a non-owner
 * without an avatar falls back to the user's initials.
 */
export const normalizeRole = (role?: string | null): string => {
  const normalized = (role ?? '').trim().toUpperCase()

  return normalized || 'UNASSIGNED'
}

export const isOwnerRole = (role?: string | null): boolean => {
  const normalized = normalizeRole(role)

  return normalized === 'ADMIN' || normalized === 'OWNER'
}

const getUserInitials = (userName?: string | null): string => {
  const first = (userName ?? '').trim().charAt(0)

  return (first || 'U').toUpperCase()
}

export interface IdentityAvatarInput {
  role?: string | null
  tenantLogoUrl?: string | null
  userAvatarUrl?: string | null
  tenantName?: string | null
  userName?: string | null
}

export interface IdentityAvatar {

  /** URL of the image to render, or null when initials must be used. */
  image: string | null

  /** Initials to render when `image` is null. */
  initials: string
}

export function resolveIdentityAvatar(input: IdentityAvatarInput): IdentityAvatar {
  if (isOwnerRole(input.role)) {
    return {
      image: input.tenantLogoUrl?.trim() || null,
      initials: getTenantInitials(input.tenantName)
    }
  }

  return {
    image: input.userAvatarUrl?.trim() || null,
    initials: getUserInitials(input.userName)
  }
}
