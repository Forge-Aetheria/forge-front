import { z } from 'zod'

export type PhoneMode = 'VE' | 'VE_MOBILE' | 'INTERNATIONAL'

export const VE_MOBILE_PREFIXES = ['0412', '0414', '0416', '0424', '0426'] as const
export const VE_PHONE_CANONICAL_LENGTH = 15
export const INTERNATIONAL_PHONE_MIN_LENGTH = 7
export const INTERNATIONAL_PHONE_MAX_LENGTH = 20

export const VE_PHONE_ERROR = 'Ingrese un teléfono venezolano válido (ej. 0412-1234567 o +58 412-1234567).'
export const VE_MOBILE_PHONE_ERROR = 'Ingrese un teléfono móvil venezolano válido (0412, 0414, 0416, 0424 o 0426).'
export const INTERNATIONAL_PHONE_ERROR =
  'Ingrese un teléfono internacional válido (7 a 20 caracteres: dígitos y + - ( ) espacio).'
export const REQUIRED_PHONE_ERROR = 'El teléfono es obligatorio.'

type PhoneOptions = {
  mode?: PhoneMode
  required?: boolean
  initialValue?: string | null
  requiredMessage?: string
}

type PhoneResult<Value = string | undefined> = { ok: true; value: Value } | { ok: false; error: string }

const nationalLength = 10
const mobilePrefixes = new Set<string>(VE_MOBILE_PREFIXES)
const veSeparators = /[ ().-]/g

function formatWithPrefix(prefix: string, digits: string, prefixLength: number): string {
  const head = digits.slice(0, prefixLength)
  const subscriber = digits.slice(prefixLength)

  return prefix + head + (subscriber ? `-${subscriber}` : '')
}

export function formatPhoneInput(raw: string, mode: PhoneMode = 'VE'): string {
  if (mode === 'INTERNATIONAL') {
    return raw.replace(/[^0-9+() -]/g, '').trimStart().slice(0, INTERNATIONAL_PHONE_MAX_LENGTH)
  }

  const compact = raw.replace(/[^0-9+]/g, '')
  const leadingPlus = compact.startsWith('+')
  const digits = compact.replace(/\+/g, '')

  if (digits.startsWith('58')) {
    const national = digits.slice(2).replace(/^0/, '').slice(0, nationalLength)

    return national ? formatWithPrefix('+58 ', national, 3) : '+58'
  }

  if (leadingPlus) return `+${digits.slice(0, nationalLength + 2)}`

  return formatWithPrefix('', digits.slice(0, nationalLength + 1), 4)
}

export function parseVenezuelanPhone(raw: string, { mobileOnly = false } = {}): string | undefined {
  const compact = raw.trim().replace(veSeparators, '')
  const match = /^(?:\+?580?|0)([0-9]{10})$/.exec(compact)

  if (!match) return undefined

  const national = match[1]
  const isMobile = mobilePrefixes.has(`0${national.slice(0, 3)}`)

  if (!isMobile && (mobileOnly || !national.startsWith('2'))) return undefined

  return formatWithPrefix('+58 ', national, 3)
}

export function isPhoneUnchanged(value: string | null | undefined, initialValue?: string | null): boolean {
  return initialValue != null && value?.trim() === initialValue.trim()
}

function phoneError(mode: PhoneMode): string {
  if (mode === 'INTERNATIONAL') return INTERNATIONAL_PHONE_ERROR
  if (mode === 'VE_MOBILE') return VE_MOBILE_PHONE_ERROR

  return VE_PHONE_ERROR
}

export function validatePhoneValue(
  raw: string | null | undefined,
  options: PhoneOptions & { required: true }
): PhoneResult<string>
export function validatePhoneValue(raw: string | null | undefined, options?: PhoneOptions): PhoneResult

export function validatePhoneValue(raw: string | null | undefined, options: PhoneOptions = {}): PhoneResult {
  const { mode = 'VE', required = false, initialValue, requiredMessage = REQUIRED_PHONE_ERROR } = options
  const value = raw?.trim()

  if (!value) return required ? { ok: false, error: requiredMessage } : { ok: true, value: undefined }
  if (isPhoneUnchanged(value, initialValue)) return { ok: true, value }

  if (mode === 'INTERNATIONAL') {
    const valid =
      value.length >= INTERNATIONAL_PHONE_MIN_LENGTH &&
      value.length <= INTERNATIONAL_PHONE_MAX_LENGTH &&
      /^[0-9+() -]+$/.test(value)

    return valid ? { ok: true, value } : { ok: false, error: phoneError(mode) }
  }

  const normalized = parseVenezuelanPhone(value, { mobileOnly: mode === 'VE_MOBILE' })

  return normalized ? { ok: true, value: normalized } : { ok: false, error: phoneError(mode) }
}

export function normalizePhoneValue(raw: string | null | undefined, options: PhoneOptions = {}): string | undefined {
  const result = validatePhoneValue(raw, options)

  return result.ok ? result.value : undefined
}

export function createPhoneSchema(options: PhoneOptions = {}) {
  return z
    .string(phoneError(options.mode ?? 'VE'))
    .optional()
    .transform((raw, ctx) => {
      const result = validatePhoneValue(raw, options)

      if (result.ok) return result.value

      ctx.addIssue({ code: 'custom', message: result.error })

      return z.NEVER
    })
}

export const phoneSchema = createPhoneSchema()
export const veMobilePhoneSchema = createPhoneSchema({ mode: 'VE_MOBILE' })
export const internationalPhoneSchema = createPhoneSchema({ mode: 'INTERNATIONAL' })
