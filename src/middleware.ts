import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { sanitizeRedirectPath } from '@/utils/redirect'

// Rutas públicas que no requieren autenticación
const PUBLIC_PATHS = [
  '/login',
  '/register',
  '/forgot-password',
  '/verify-email',
  '/reset-password',
  '/api'
]

// Extensiones explícitas de archivos estáticos en public/ (reemplaza pathname.includes('.'))
const STATIC_ASSET_REGEX = /\.(?:png|jpe?g|gif|svg|ico|webp|woff2?|ttf|eot|css|js|map|json|txt|xml)$/i

/**
 * Valida estructura JWT (3 segmentos) y expiración (`exp`) en Edge middleware
 * (TICK-097 / HIGH-FE-02). En modo E2E mock permite tokens de prueba explícitos.
 */
function hasValidAccessToken(token: string | undefined): boolean {
  if (!token || token.trim().length === 0) {
    return false
  }

  if (
    process.env.NODE_ENV !== 'production' &&
    (process.env.NEXT_PUBLIC_ENABLE_E2E_MOCKS === 'true' || token.startsWith('fake-access-'))
  ) {
    return true
  }

  const parts = token.split('.')

  if (parts.length !== 3) {
    return false
  }

  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=')
    const payload = JSON.parse(atob(padded)) as { exp?: unknown; sub?: unknown }

    if (typeof payload.sub !== 'string' || payload.sub.length === 0) {
      return false
    }

    if (typeof payload.exp === 'number' && payload.exp <= Math.floor(Date.now() / 1000)) {
      return false
    }

    return true
  } catch {
    return false
  }
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl

  // Permitir únicamente assets internos de Next y archivos estáticos con extensión permitida
  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/images') ||
    pathname.startsWith('/favicon') ||
    STATIC_ASSET_REGEX.test(pathname)
  ) {
    return NextResponse.next()
  }

  const rawToken = request.cookies.get('foundly_access_token')?.value
  const isAuthenticated = hasValidAccessToken(rawToken)
  const isPublicPath = PUBLIC_PATHS.some(path => pathname === path || pathname.startsWith(`${path}/`))

  // 1. Si no está autenticado y trata de acceder a una ruta protegida -> Redirigir a /login
  if (!isAuthenticated && !isPublicPath) {
    const loginUrl = new URL('/login', request.url)

    if (pathname !== '/') {
      const safeTarget = sanitizeRedirectPath(pathname, '')

      if (safeTarget) {
        loginUrl.searchParams.set('redirectTo', safeTarget)
      }
    }

    const response = NextResponse.redirect(loginUrl)

    // Limpiar cookie corrupta o expirada
    if (rawToken) {
      response.cookies.set('foundly_access_token', '', { path: '/', maxAge: 0 })
    }

    return response
  }

  // 2. Si ya está autenticado y visita /login -> Redirigir a /home
  if (isAuthenticated && pathname === '/login') {
    return NextResponse.redirect(new URL('/home', request.url))
  }

  // 3. Si visita la raíz '/', redirigir según estado de autenticación (307 temporal)
  if (pathname === '/') {
    return NextResponse.redirect(new URL(isAuthenticated ? '/home' : '/login', request.url))
  }

  return NextResponse.next()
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
