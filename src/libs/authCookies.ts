import type { NextResponse } from 'next/server'

import type { AuthSession } from '@/types/authTypes'

export const ACCESS_COOKIE = 'foundly_access_token'
export const REFRESH_COOKIE = 'foundly_refresh_token'
export const SESSION_INDICATOR_COOKIE = 'foundly_session_active'

export const AUTH_NO_STORE = { 'Cache-Control': 'private, no-store' }

const REFRESH_MAX_AGE = 60 * 60 * 24 * 30
const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const
}

export function readAccessSession(accessToken: string | undefined): Omit<AuthSession, 'refreshToken'> | null {
  if (!accessToken) return null

  const parts = accessToken.split('.')

  if (parts.length !== 3) return null

  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=')
    const { sub, exp } = JSON.parse(atob(padded)) as { sub?: unknown; exp?: unknown }
    const now = Math.floor(Date.now() / 1000)

    if (typeof sub !== 'string' || !sub || typeof exp !== 'number' || !Number.isFinite(exp) || exp <= now) {
      return null
    }

    return { accessToken, expiresAt: exp, expiresIn: exp - now, tokenType: 'bearer' }
  } catch {
    return null
  }
}

export function setSessionIndicator(response: NextResponse, maxAge = REFRESH_MAX_AGE) {
  response.cookies.set(SESSION_INDICATOR_COOKIE, maxAge > 0 ? '1' : '', { ...cookieOptions, path: '/', maxAge })
}

export function clearAccessCookie(response: NextResponse) {
  response.cookies.set(ACCESS_COOKIE, '', { ...cookieOptions, path: '/', maxAge: 0 })
}

export function clearAuthCookies(response: NextResponse) {
  clearAccessCookie(response)
  response.cookies.set(REFRESH_COOKIE, '', { ...cookieOptions, path: '/api/auth', maxAge: 0 })
  setSessionIndicator(response, 0)
}

export function setAuthCookies(response: NextResponse, accessToken: string, maxAge: number, refreshToken?: string) {
  response.cookies.set(ACCESS_COOKIE, accessToken, { ...cookieOptions, path: '/', maxAge })

  if (refreshToken) {
    response.cookies.set(REFRESH_COOKIE, refreshToken, {
      ...cookieOptions,
      path: '/api/auth',
      maxAge: REFRESH_MAX_AGE
    })
    setSessionIndicator(response)
  }
}
