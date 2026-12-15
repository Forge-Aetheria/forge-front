import type { NextConfig } from 'next'

const isProd = process.env.NODE_ENV === 'production'

const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' http://localhost:* http://127.0.0.1:* https:",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'"
].join('; ')

const baseSecurityHeaders = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  { key: 'Content-Security-Policy', value: contentSecurityPolicy },
  ...(isProd
    ? [{ key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' }]
    : [])
]

const nextConfig: NextConfig = {
  basePath: process.env.BASEPATH,
  headers: async () => [
    {
      source: '/(.*)',
      headers: baseSecurityHeaders
    },
    {
      source: '/reset-password',
      headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }]
    },
    {
      source: '/verify-email',
      headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }]
    }
  ]
}

export default nextConfig
