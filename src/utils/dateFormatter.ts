import { DateTime } from 'luxon'

export interface DateFormatOptions {

  /** BCP-47 locale. Defaults to `es-VE`. */
  locale?: string

  /** IANA timezone used to render the instant. Defaults to `America/Caracas`. */
  zone?: string

  /** Value returned when the input is empty or not a valid date. Defaults to `—`. */
  fallback?: string
}

const DEFAULT_LOCALE = 'es-VE'
const DEFAULT_ZONE = 'America/Caracas'
const DEFAULT_FALLBACK = '—'

function resolve(value: Date | number | string | null | undefined, zone: string): DateTime | null {
  if (value === null || value === undefined || value === '') {
    return null
  }

  if (value instanceof Date) {
    return DateTime.fromJSDate(value, { zone })
  }

  if (typeof value === 'number') {
    return DateTime.fromMillis(value, { zone })
  }

  const parsed = DateTime.fromISO(value, { zone })

  return parsed.isValid ? parsed : null
}

function isAlreadyHumanString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && !value.includes('T')
}

/**
 * Shared, reusable date/time formatter for the entire forge-front system.
 *
 * Use this utility instead of ad-hoc `toLocaleString` / `toLocaleDateString`
 * calls so every screen renders dates with the same locale (`es-VE`) and
 * timezone (`America/Caracas`) and an identical `dd/LL/yyyy HH:mm` shape.
 * It accepts ISO strings, `Date` or epoch millis, and preserves legacy
 * already-formatted strings (e.g. historical audit rows) unchanged.
 */
export function formatDateTime(
  value: Date | number | string | null | undefined,
  options: DateFormatOptions & { includeSeconds?: boolean } = {}
): string {
  const {
    locale = DEFAULT_LOCALE,
    zone = DEFAULT_ZONE,
    fallback = DEFAULT_FALLBACK,
    includeSeconds = false
  } = options

  const dateTime = resolve(value, zone)

  if (dateTime === null || !dateTime.isValid) {
    return isAlreadyHumanString(value) ? value : fallback
  }

  return dateTime.setLocale(locale).toFormat(includeSeconds ? 'dd/LL/yyyy HH:mm:ss' : 'dd/LL/yyyy HH:mm')
}

/**
 * Shared, reusable date-only formatter for the entire forge-front system.
 *
 * Same contract as {@link formatDateTime} but renders only `dd/LL/yyyy`.
 */
export function formatDate(
  value: Date | number | string | null | undefined,
  options: DateFormatOptions = {}
): string {
  const { locale = DEFAULT_LOCALE, zone = DEFAULT_ZONE, fallback = DEFAULT_FALLBACK } = options
  const dateTime = resolve(value, zone)

  if (dateTime === null || !dateTime.isValid) {
    return isAlreadyHumanString(value) ? value : fallback
  }

  return dateTime.setLocale(locale).toFormat('dd/LL/yyyy')
}

/**
 * Shared, reusable time-only formatter for the entire forge-front system.
 *
 * Same contract as {@link formatDateTime} but renders only `HH:mm` (or
 * `HH:mm:ss` when `includeSeconds` is set). Used by badges and short labels
 * that must not show a date.
 */
export function formatTime(
  value: Date | number | string | null | undefined,
  options: DateFormatOptions & { includeSeconds?: boolean } = {}
): string {
  const {
    locale = DEFAULT_LOCALE,
    zone = DEFAULT_ZONE,
    fallback = DEFAULT_FALLBACK,
    includeSeconds = false
  } = options

  const dateTime = resolve(value, zone)

  if (dateTime === null || !dateTime.isValid) {
    return isAlreadyHumanString(value) ? value : fallback
  }

  return dateTime.setLocale(locale).toFormat(includeSeconds ? 'HH:mm:ss' : 'HH:mm')
}
