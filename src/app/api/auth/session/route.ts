import { NextResponse, type NextRequest } from 'next/server'

const ACCESS_COOKIE = 'foundly_access_token'
const REFRESH_COOKIE = 'foundly_refresh_token'
const IS_PROD = process.env.NODE_ENV === 'production'

/**
 * BFF session cookie endpoint (TICK-097 / HIGH-FE-01).
 * Sets HttpOnly + SameSite=Lax (+ Secure in production) auth cookies so tokens
 * are not exposed to client-side JavaScript via document.cookie.
 */
export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      accessToken?: unknown
      refreshToken?: unknown
      expiresIn?: unknown
    }

    if (typeof body.accessToken !== 'string' || body.accessToken.trim().length === 0) {
      return NextResponse.json({ error: 'Invalid accessToken' }, { status: 400 })
    }

    const maxAge =
      typeof body.expiresIn === 'number' && Number.isFinite(body.expiresIn) && body.expiresIn > 0
        ? Math.floor(body.expiresIn)
        : 3600

    const response = NextResponse.json({ ok: true })

    response.cookies.set(ACCESS_COOKIE, body.accessToken, {
      httpOnly: true,
      secure: IS_PROD,
      sameSite: 'lax',
      path: '/',
      maxAge
    })

    if (typeof body.refreshToken === 'string' && body.refreshToken.trim().length > 0) {
      response.cookies.set(REFRESH_COOKIE, body.refreshToken, {
        httpOnly: true,
        secure: IS_PROD,
        sameSite: 'lax',
        path: '/api/auth',
        maxAge: 60 * 60 * 24 * 30
      })
    }

    return response
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true })

  response.cookies.set(ACCESS_COOKIE, '', {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: 'lax',
    path: '/',
    maxAge: 0
  })

  response.cookies.set(REFRESH_COOKIE, '', {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: 'lax',
    path: '/api/auth',
    maxAge: 0
  })

  return response
}
