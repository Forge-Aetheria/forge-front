import { NextResponse, type NextRequest } from 'next/server'

import { ACCESS_COOKIE, AUTH_NO_STORE, SESSION_INDICATOR_COOKIE, clearAccessCookie, readAccessSession } from '@/libs/authCookies'
import { sanitizeAuthReturnPath, sanitizeRedirectPath } from '@/utils/redirect'

const PUBLIC_PATHS = ['/login', '/register', '/forgot-password', '/verify-email', '/reset-password', '/api']
const STATIC_ASSET_REGEX = /\.(?:png|jpe?g|gif|svg|ico|webp|woff2?|ttf|eot|css|js|map|json|txt|xml)$/i

function redirectToRestore(request: NextRequest, target: string) {
  const url = new URL('/api/auth/refresh-redirect', request.url)

  url.searchParams.set('redirectTo', sanitizeAuthReturnPath(target))

  return NextResponse.redirect(url, { headers: AUTH_NO_STORE })
}

export function middleware(request: NextRequest) {
  const { pathname, search, searchParams } = request.nextUrl

  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/images') ||
    pathname.startsWith('/favicon') ||
    STATIC_ASSET_REGEX.test(pathname)
  ) {
    return NextResponse.next()
  }

  const rawToken = request.cookies.get(ACCESS_COOKIE)?.value
  // Preserve the existing development-only fixture tokens.
  const mockToken = rawToken?.trim() && !rawToken.includes('.') && process.env.NODE_ENV !== 'production' &&
    (process.env.NEXT_PUBLIC_ENABLE_E2E_MOCKS === 'true' || rawToken.startsWith('fake-access-'))

  const isAuthenticated = Boolean(mockToken || readAccessSession(rawToken))
  const sessionActive = request.cookies.get(SESSION_INDICATOR_COOKIE)?.value === '1'

  if (pathname === '/login') {
    const target = sanitizeAuthReturnPath(searchParams.get('redirectTo'))

    if (isAuthenticated) {
      return NextResponse.redirect(new URL(target, request.url), { headers: AUTH_NO_STORE })
    }

    if (sessionActive && !searchParams.has('reason') && searchParams.get('sessionExpired') !== '1') {
      return redirectToRestore(request, target)
    }

    return NextResponse.next()
  }

  if (PUBLIC_PATHS.some(path => pathname === path || pathname.startsWith(`${path}/`))) {
    return NextResponse.next()
  }

  if (isAuthenticated) {
    return pathname === '/'
      ? NextResponse.redirect(new URL('/home', request.url), { headers: AUTH_NO_STORE })
      : NextResponse.next()
  }

  if (sessionActive) {
    return redirectToRestore(request, pathname === '/' ? '/home' : pathname + search)
  }

  const login = new URL('/login', request.url)
  const target = sanitizeRedirectPath(pathname + search, '')

  if (pathname !== '/' && target) {
    login.searchParams.set('redirectTo', target)
  }

  const response = NextResponse.redirect(login, { headers: AUTH_NO_STORE })

  if (rawToken) {
    clearAccessCookie(response)
  }

  return response
}

export const config = {
  matcher: [
    /*
     * Coincidir con todas las rutas excepto:
     * - api (si se usan endpoints internos)
     * - _next/static (archivos estáticos)
     * - _next/image (optimización de imágenes)
     * - favicon.ico (favicon)
     */
    '/((?!api|_next/static|_next/image|favicon.ico).*)'
  ]
}
