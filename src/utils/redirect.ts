/**
 * Sanitizes an internal redirect path to prevent open-redirect vulnerabilities
 * (TICK-097 / MED-FE-01). Only allows relative paths starting with a single '/'.
 */
export function sanitizeRedirectPath(
  raw: string | null | undefined,
  fallback = '/home'
): string {
  if (!raw || typeof raw !== 'string') {
    return fallback
  }

  const trimmed = raw.trim()

  // Reject empty, protocol-relative ('//'), backslash ('/\'), or control characters
  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.startsWith('/\\') ||
    /[\u0000-\u001F\u007F]/.test(trimmed)
  ) {
    return fallback
  }

  try {
    const parsed = new URL(trimmed, 'http://localhost')

    if (parsed.origin !== 'http://localhost') {
      return fallback
    }

    return `${parsed.pathname}${parsed.search}${parsed.hash}`
  } catch {
    return fallback
  }
}
