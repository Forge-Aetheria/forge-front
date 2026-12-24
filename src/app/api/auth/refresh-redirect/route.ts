import { NextResponse, type NextRequest } from 'next/server'

import { ACCESS_COOKIE, AUTH_NO_STORE, REFRESH_COOKIE, clearAuthCookies, readAccessSession, setAuthCookies } from '@/libs/authCookies'
import { rotateAuthSession } from '@/libs/serverAuthRefresh'
import { sanitizeAuthReturnPath } from '@/utils/redirect'

export async function GET(request: NextRequest) {
  const target = sanitizeAuthReturnPath(request.nextUrl.searchParams.get('redirectTo'))
  const destination = new URL(target, request.url)

  // A concurrent navigation may already have installed the rotated cookies.
  if (readAccessSession(request.cookies.get(ACCESS_COOKIE)?.value)) {
    return NextResponse.redirect(destination, { headers: AUTH_NO_STORE })
  }

  const result = await rotateAuthSession(request.cookies.get(REFRESH_COOKIE)?.value)

  if (result.status === 'refreshed') {
    const { accessToken, refreshToken, expiresAt } = result.session
    const response = NextResponse.redirect(destination, { headers: AUTH_NO_STORE })

    setAuthCookies(response, accessToken, Math.max(0, expiresAt - Math.floor(Date.now() / 1000)), refreshToken)

    return response
  }

  const login = new URL('/login', request.url)

  login.searchParams.set('redirectTo', target)

  if (result.status === 'unavailable') {
    login.searchParams.set('reason', 'auth_unavailable')
  }

  const response = NextResponse.redirect(login, { headers: AUTH_NO_STORE })

  if (result.status === 'unauthenticated') {
    clearAuthCookies(response)
  }

  return response
}
