import { NextResponse, type NextRequest } from 'next/server'

import {
  ACCESS_COOKIE,
  AUTH_NO_STORE,
  REFRESH_COOKIE,
  SESSION_INDICATOR_COOKIE,
  clearAuthCookies,
  readAccessSession,
  setAuthCookies,
  setSessionIndicator
} from '@/libs/authCookies'

export async function GET(request: NextRequest) {
  const session = readAccessSession(request.cookies.get(ACCESS_COOKIE)?.value)

  if (!session) {
    return NextResponse.json({ error: 'No active session' }, { status: 401, headers: AUTH_NO_STORE })
  }

  const response = NextResponse.json(session, { headers: AUTH_NO_STORE })

  if (!request.cookies.has(SESSION_INDICATOR_COOKIE) && request.cookies.has(REFRESH_COOKIE)) {
    setSessionIndicator(response)
  }

  return response
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      accessToken?: unknown
      refreshToken?: unknown
      expiresIn?: unknown
    }

    if (typeof body.accessToken !== 'string' || !body.accessToken.trim()) {
      return NextResponse.json({ error: 'Invalid accessToken' }, { status: 400, headers: AUTH_NO_STORE })
    }

    const maxAge =
      typeof body.expiresIn === 'number' && Number.isFinite(body.expiresIn) && body.expiresIn > 0
        ? Math.floor(body.expiresIn)
        : 3600

    const response = NextResponse.json({ ok: true }, { headers: AUTH_NO_STORE })
    const refreshToken = typeof body.refreshToken === 'string' ? body.refreshToken.trim() : undefined

    setAuthCookies(response, body.accessToken, maxAge, refreshToken)

    return response
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400, headers: AUTH_NO_STORE })
  }
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true }, { headers: AUTH_NO_STORE })

  clearAuthCookies(response)

  return response
}
