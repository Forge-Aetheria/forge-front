import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'

const ACCESS_COOKIE = 'foundly_access_token'
const REFRESH_COOKIE = 'foundly_refresh_token'
const IS_PROD = process.env.NODE_ENV === 'production'
const GRAPHQL_ENDPOINT = process.env.NEXT_PUBLIC_GRAPHQL_ENDPOINT || 'http://localhost:4000/graphql'

const REFRESH_MUTATION = `
  mutation RefreshSession($input: RefrescarSesionInput!) {
    refreshSession(input: $input) {
      accessToken
      refreshToken
      expiresIn
      expiresAt
      tokenType
    }
  }
`

/**
 * BFF refresh endpoint (TICK-097 / HIGH-FE-01): reads the HttpOnly refresh
 * cookie on the server, rotates tokens with forge-backend, sets updated
 * HttpOnly cookies, and returns the short-lived access session without
 * exposing refreshToken to client JavaScript.
 */
export async function POST() {
  const cookieStore = await cookies()
  const refreshToken = cookieStore.get(REFRESH_COOKIE)?.value

  if (!refreshToken) {
    return NextResponse.json({ error: 'No refresh token' }, { status: 401 })
  }

  try {
    const upstream = await fetch(GRAPHQL_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: REFRESH_MUTATION,
        variables: { input: { refreshToken } }
      })
    })

    if (!upstream.ok) {
      return NextResponse.json({ error: 'Refresh failed' }, { status: 401 })
    }

    const json = (await upstream.json()) as {
      data?: {
        refreshSession?: {
          accessToken: string
          refreshToken: string
          expiresIn: number
          expiresAt: number
          tokenType: string
        }
      }
      errors?: unknown[]
    }

    const session = json.data?.refreshSession

    if (!session || (json.errors && json.errors.length > 0)) {
      return NextResponse.json({ error: 'Invalid refresh session' }, { status: 401 })
    }

    const maxAge = Number.isFinite(session.expiresIn) && session.expiresIn > 0
      ? Math.floor(session.expiresIn)
      : 3600

    const response = NextResponse.json({
      accessToken: session.accessToken,
      expiresIn: session.expiresIn,
      expiresAt: session.expiresAt,
      tokenType: session.tokenType
    })

    response.cookies.set(ACCESS_COOKIE, session.accessToken, {
      httpOnly: true,
      secure: IS_PROD,
      sameSite: 'lax',
      path: '/',
      maxAge
    })

    if (session.refreshToken) {
      response.cookies.set(REFRESH_COOKIE, session.refreshToken, {
        httpOnly: true,
        secure: IS_PROD,
        sameSite: 'lax',
        path: '/api/auth',
        maxAge: 60 * 60 * 24 * 30
      })
    }

    return response
  } catch {
    return NextResponse.json({ error: 'Upstream unavailable' }, { status: 503 })
  }
}
