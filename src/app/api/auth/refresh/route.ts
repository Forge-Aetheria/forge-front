import { NextResponse, type NextRequest } from 'next/server'

import { AUTH_NO_STORE, REFRESH_COOKIE, clearAuthCookies, setAuthCookies } from '@/libs/authCookies'
import { rotateAuthSession } from '@/libs/serverAuthRefresh'

export async function POST(request: NextRequest) {
  const result = await rotateAuthSession(request.cookies.get(REFRESH_COOKIE)?.value)

  if (result.status === 'unavailable') {
    return NextResponse.json({ error: 'Upstream unavailable' }, { status: 503, headers: AUTH_NO_STORE })
  }

  if (result.status === 'unauthenticated') {
    const response = NextResponse.json({ error: 'Invalid refresh session' }, { status: 401, headers: AUTH_NO_STORE })

    clearAuthCookies(response)

    return response
  }

  const { accessToken, refreshToken, expiresIn, expiresAt, tokenType } = result.session
  const response = NextResponse.json({ accessToken, expiresIn, expiresAt, tokenType }, { headers: AUTH_NO_STORE })

  setAuthCookies(response, accessToken, Math.max(0, expiresAt - Math.floor(Date.now() / 1000)), refreshToken)

  return response
}
