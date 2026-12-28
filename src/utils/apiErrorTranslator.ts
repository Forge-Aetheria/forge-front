/**
 * Centralized API & GraphQL error translator and sanitizer (TICK-112).
 *
 * Converts raw GraphQL, HTTP, network, class-validator, Supabase Auth, and
 * unknown runtime errors into clean, user-facing Spanish messages without
 * leaking stack traces, Prisma/SQL details, or GraphQL AST internals.
 */

export const DEFAULT_API_ERROR_MESSAGE = 'Ocurrió un error inesperado. Inténtalo de nuevo.'

const GENERIC_SERVER_ERROR_MESSAGE = 'Error interno del servidor. Inténtalo de nuevo más tarde.'
const SERVICE_UNAVAILABLE_MESSAGE = 'El servicio no está disponible temporalmente. Inténtalo de nuevo en unos momentos.'

const MASKED_SERVER_CODES = new Set<string>([
  'INTERNAL_SERVER_ERROR',
  'INTERNAL_ERROR',
  '500',
  'HTTP_500'
])

const MASKED_UNAVAILABLE_CODES = new Set<string>([
  '502',
  '503',
  '504',
  'HTTP_502',
  'HTTP_503',
  'HTTP_504'
])

const ALWAYS_MAPPED_CODES = new Set<string>([
  'GRAPHQL_VALIDATION_FAILED',
  'GRAPHQL_PARSE_FAILED',
  'BCV_PROVIDER_UNAVAILABLE',
  'TIMEOUT_ERROR',
  'NETWORK_ERROR'
])

const CODE_MESSAGES: Record<string, string> = {
  UNAUTHENTICATED: 'Tu sesión ha expirado o no es válida. Inicia sesión nuevamente.',
  '401': 'Tu sesión ha expirado o no es válida. Inicia sesión nuevamente.',
  HTTP_401: 'Tu sesión ha expirado o no es válida. Inicia sesión nuevamente.',
  FORBIDDEN: 'No tienes permisos para realizar esta acción.',
  '403': 'No tienes permisos para realizar esta acción.',
  HTTP_403: 'No tienes permisos para realizar esta acción.',
  FEATURE_NOT_ENABLED: 'Este módulo no está habilitado para tu empresa.',
  NOT_FOUND: 'No se encontró el recurso solicitado.',
  '404': 'No se encontró el recurso solicitado.',
  HTTP_404: 'No se encontró el recurso solicitado.',
  TENANT_NOT_FOUND: 'No se encontró la empresa asociada a tu cuenta.',
  RATE_LIMITED: 'Demasiadas solicitudes en poco tiempo. Espera unos segundos e inténtalo de nuevo.',
  '429': 'Demasiadas solicitudes en poco tiempo. Espera unos segundos e inténtalo de nuevo.',
  HTTP_429: 'Demasiadas solicitudes en poco tiempo. Espera unos segundos e inténtalo de nuevo.',
  BAD_USER_INPUT: 'Los datos ingresados no son válidos. Revisa el formulario e inténtalo de nuevo.',
  VALIDATION_ERROR: 'Los datos ingresados no son válidos. Revisa el formulario e inténtalo de nuevo.',
  '400': 'Los datos ingresados no son válidos. Revisa el formulario e inténtalo de nuevo.',
  HTTP_400: 'Los datos ingresados no son válidos. Revisa el formulario e inténtalo de nuevo.',
  '409': 'Ya existe un registro con los mismos datos.',
  HTTP_409: 'Ya existe un registro con los mismos datos.',
  INVALID_CREDENTIALS: 'Correo electrónico o contraseña incorrectos.',
  EMAIL_NOT_CONFIRMED: 'Debes confirmar tu correo electrónico antes de iniciar sesión.',
  ACCOUNT_NOT_PROVISIONED: 'Tu cuenta aún no está asociada a una empresa válida.',
  INVALID_OR_EXPIRED_TOKEN: 'El enlace o token ha expirado o no es válido.',
  WEAK_PASSWORD: 'La contraseña no cumple con los requisitos mínimos de seguridad.',
  CURRENT_PASSWORD_INVALID: 'La contraseña actual no es correcta.',
  PASSWORD_REUSE: 'La nueva contraseña debe ser diferente a la actual.',
  AVATAR_INVALID: 'La imagen seleccionada no es válida o supera el tamaño permitido.',
  TENANT_SLUG_TAKEN: 'El identificador de empresa ya está en uso.',
  BCV_PROVIDER_UNAVAILABLE: 'No se pudo obtener la tasa oficial del BCV. Inténtalo de nuevo más tarde.',
  AUTH_PROVIDER_UNAVAILABLE: 'El servicio de autenticación no está disponible temporalmente. Inténtalo más tarde.',
  PLATFORM_ELEVATION_REQUIRED: 'Esta acción requiere verificación adicional de administrador.',
  PLATFORM_ELEVATION_EXPIRED: 'La sesión elevada expiró. Vuelve a confirmar tu PIN.',
  PLATFORM_PIN_CONFIG_INVALID: 'La configuración de PIN de administrador no es válida.',
  INVALID_MODULE: 'El módulo seleccionado no es válido.',
  TIMEOUT_ERROR: 'La solicitud tardó demasiado en responder. Verifica tu conexión e inténtalo de nuevo.',
  NETWORK_ERROR: 'No fue posible conectar con el servidor. Verifica tu conexión a internet.',
  GRAPHQL_VALIDATION_FAILED: 'La solicitud enviada al servidor no es válida.',
  GRAPHQL_PARSE_FAILED: 'La solicitud enviada al servidor no es válida.',
  OVER_RECEIPT: 'La cantidad recibida excede la cantidad pendiente.',
  RATE_NOT_FOUND: 'No existe una tasa de cambio vigente configurada para la fecha seleccionada.',
  UNBALANCED_ENTRY: 'El asiento contable no está cuadrado.',
  CURRENCY_MISMATCH: 'La moneda no coincide con la configuración del documento.',
  ALREADY_REVERSED: 'El registro ya fue reversado anteriormente.',
  ENTRY_NOT_REVERSIBLE: 'Este asiento no puede ser reversado en su estado actual.',
  SALES_QUOTE_VALIDITY_EXPIRED: 'La cotización de venta ha vencido.',
  SALES_QUOTE_RATE_CHANGED: 'La tasa de cambio varió desde la emisión de la cotización.',
  SALES_RATE_NOT_FOUND: 'No se encontró una tasa de cambio vigente para calcular la venta.',
  ACCOUNT_NOT_FOUND: 'No se encontró la cuenta contable especificada.',
  INVALID_PERIOD_RANGE: 'El rango de fechas del período contable no es válido.'
}

const FIELD_LABELS: Record<string, string> = {
  email: 'correo electrónico',
  password: 'contraseña',
  currentPassword: 'contraseña actual',
  newPassword: 'nueva contraseña',
  fullName: 'nombre completo',
  name: 'nombre',
  phone: 'teléfono',
  description: 'descripción',
  rate: 'tasa',
  amount: 'monto',
  quantity: 'cantidad',
  roleId: 'rol',
  roleIds: 'roles',
  permissionIds: 'permisos',
  currency: 'moneda',
  effectiveDate: 'fecha efectiva',
  notes: 'notas'
}

const formatFieldLabel = (rawField: string): string => {
  const leaf = rawField.split('.').pop() ?? rawField

  return FIELD_LABELS[leaf] ?? rawField
}

const ENGLISH_PATTERNS: ReadonlyArray<{
  regex: RegExp
  format: (match: RegExpMatchArray) => string
}> = [
  // Network / fetch errors
  {
    regex: /\b(failed to fetch|networkerror|load failed|fetch failed|network request failed)\b/i,
    format: () => CODE_MESSAGES.NETWORK_ERROR
  },

  // Auth / Supabase English messages
  {
    regex: /^invalid login credentials$/i,
    format: () => CODE_MESSAGES.INVALID_CREDENTIALS
  },
  {
    regex: /^user already registered$/i,
    format: () => 'Ya existe un usuario registrado con ese correo electrónico.'
  },
  {
    regex: /^email not confirmed$/i,
    format: () => CODE_MESSAGES.EMAIL_NOT_CONFIRMED
  },
  {
    regex: /^password should be at least (\d+) characters$/i,
    format: m => `La contraseña debe tener al menos ${m[1]} caracteres.`
  },
  {
    regex: /^new password should be different from the old password$/i,
    format: () => CODE_MESSAGES.PASSWORD_REUSE
  },
  {
    regex: /^(forbidden resource|forbidden)$/i,
    format: () => CODE_MESSAGES.FORBIDDEN
  },
  {
    regex: /^unauthorized$/i,
    format: () => CODE_MESSAGES.UNAUTHENTICATED
  },
  {
    regex: /^not found$/i,
    format: () => CODE_MESSAGES.NOT_FOUND
  },
  {
    regex: /^too many requests$/i,
    format: () => CODE_MESSAGES.RATE_LIMITED
  },
  {
    regex: /^internal server error$/i,
    format: () => GENERIC_SERVER_ERROR_MESSAGE
  },
  {
    regex: /^bad request$/i,
    format: () => CODE_MESSAGES.BAD_USER_INPUT
  },

  // class-validator English messages
  {
    regex: /^property ([^,]+) should not exist$/i,
    format: m => `El campo ${formatFieldLabel(m[1])} no está permitido.`
  },
  {
    regex: /^([^,]+) should not be empty$/i,
    format: m => `El campo ${formatFieldLabel(m[1])} es obligatorio.`
  },
  {
    regex: /^([^,]+) should not be null or undefined$/i,
    format: m => `El campo ${formatFieldLabel(m[1])} es obligatorio.`
  },
  {
    regex: /^([^,]+) must be an email$/i,
    format: m => `El campo ${formatFieldLabel(m[1])} debe ser un correo electrónico válido.`
  },
  {
    regex: /^([^,]+) must be longer than or equal to (\d+) characters$/i,
    format: m => `El campo ${formatFieldLabel(m[1])} debe tener al menos ${m[2]} caracteres.`
  },
  {
    regex: /^([^,]+) must be shorter than or equal to (\d+) characters$/i,
    format: m => `El campo ${formatFieldLabel(m[1])} no debe superar los ${m[2]} caracteres.`
  },
  {
    regex: /^([^,]+) must be a string$/i,
    format: m => `El campo ${formatFieldLabel(m[1])} debe ser un texto válido.`
  },
  {
    regex: /^([^,]+) must be a number(?: conforming to the specified constraints)?$/i,
    format: m => `El campo ${formatFieldLabel(m[1])} debe ser un número válido.`
  },
  {
    regex: /^([^,]+) must be an integer number$/i,
    format: m => `El campo ${formatFieldLabel(m[1])} debe ser un número entero.`
  },
  {
    regex: /^([^,]+) must be a positive number$/i,
    format: m => `El campo ${formatFieldLabel(m[1])} debe ser un número mayor a cero.`
  },
  {
    regex: /^([^,]+) must be a boolean value$/i,
    format: m => `El campo ${formatFieldLabel(m[1])} debe ser un valor booleano.`
  },
  {
    regex: /^([^,]+) must be a UUID$/i,
    format: m => `El campo ${formatFieldLabel(m[1])} debe ser un identificador válido.`
  },
  {
    regex: /^([^,]+) must not be less than (-?\d+(?:\.\d+)?)$/i,
    format: m => `El campo ${formatFieldLabel(m[1])} debe ser mayor o igual a ${m[2]}.`
  },
  {
    regex: /^([^,]+) must not be greater than (-?\d+(?:\.\d+)?)$/i,
    format: m => `El campo ${formatFieldLabel(m[1])} debe ser menor o igual a ${m[2]}.`
  },
  {
    regex: /^([^,]+) must be one of the following values: .+$/i,
    format: m => `El campo ${formatFieldLabel(m[1])} tiene un valor no permitido.`
  },
  {
    regex: /^([^,]+) must be an array$/i,
    format: m => `El campo ${formatFieldLabel(m[1])} debe ser una lista.`
  },
  {
    regex: /^([^,]+) must be a (?:valid ISO 8601 date string|Date instance)$/i,
    format: m => `El campo ${formatFieldLabel(m[1])} debe ser una fecha válida.`
  },
  {
    regex: /^([^,]+) must contain no more than (\d+) elements$/i,
    format: m => `El campo ${formatFieldLabel(m[1])} no debe contener más de ${m[2]} elementos.`
  },
  {
    regex: /^([^,]+) must contain at least (\d+) elements$/i,
    format: m => `El campo ${formatFieldLabel(m[1])} debe contener al menos ${m[2]} elementos.`
  },
  {
    regex: /^All ([^,]+)'s elements must be unique$/i,
    format: m => `Los elementos del campo ${formatFieldLabel(m[1])} deben ser únicos.`
  },
  {
    regex: /^([^,]+) must match .+ regular expression$/i,
    format: m => `El campo ${formatFieldLabel(m[1])} no tiene un formato válido.`
  }
]

const TECHNICAL_LEAK_PATTERNS: ReadonlyArray<RegExp> = [
  /\bat\s+[\w.<>]+\s*\([^)]+\)/, // Stack frame: at Foo.bar (/path/file.ts:10:5)
  /\bat\s+\/[^\s]+:\d+:\d+/, // Stack frame: at /path/file.ts:10:5
  /\bPrismaClient\w*/i,
  /\b(?:Unique|Foreign key) constraint failed\b/i,
  /\b(?:SELECT|INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM)\b/,
  /\b(?:ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|ERR_CONNECTION)\b/i,
  /\bCannot query field\b/i,
  /\bVariable "\$[^"]+"/,
  /\bSyntax Error:/i,
  /\b(?:TypeError|ReferenceError|RangeError|SyntaxError):/,
  /^Error:\s/,
  /\bInvalid `prisma\./i
]

const logDiagnosticIfDev = (context: string, rawError: unknown): void => {
  if (typeof process !== 'undefined' && process.env?.NODE_ENV === 'production') {
    return
  }

  console.error(`[apiErrorTranslator] ${context}`, rawError)
}

const translateEnglishMessage = (rawMessage: string): string | null => {
  const trimmed = rawMessage.trim()

  if (!trimmed) return null

  const eachValuePrefix = /^each value in /i
  const normalized = trimmed.replace(eachValuePrefix, '')

  for (const { regex, format } of ENGLISH_PATTERNS) {
    const match = normalized.match(regex)

    if (match) {
      return format(match)
    }
  }

  // Handle comma-separated aggregated class-validator messages (e.g. "email must be an email, name should not be empty")
  if (trimmed.includes(', ')) {
    const parts = trimmed.split(', ')
    const translatedParts: string[] = []
    let translatedAny = false

    for (const part of parts) {
      const trimmedPart = part.trim()
      const normalizedPart = trimmedPart.replace(eachValuePrefix, '')
      let matchedPart: string | null = null

      for (const { regex, format } of ENGLISH_PATTERNS) {
        const match = normalizedPart.match(regex)

        if (match) {
          matchedPart = format(match)
          translatedAny = true
          break
        }
      }

      translatedParts.push(matchedPart ?? trimmedPart)
    }

    if (translatedAny) {
      return translatedParts.join(' ')
    }
  }

  return null
}

/**
 * Strips unsafe technical details from a raw error message.
 * Returns `null` if the message is empty or contains technical leak indicators.
 */
export const sanitizeErrorMessage = (rawMessage: string): string | null => {
  const cleaned = rawMessage.trim().replace(/\s+/g, ' ')

  if (!cleaned) return null

  for (const pattern of TECHNICAL_LEAK_PATTERNS) {
    if (pattern.test(cleaned)) {
      return null
    }
  }

  return cleaned
}

interface ExtractedError {
  code?: string
  rawMessage?: string
}

const extractErrorInfo = (error: unknown): ExtractedError => {
  if (error === null || error === undefined) {
    return {}
  }

  if (typeof error === 'string') {
    return { rawMessage: error }
  }

  if (typeof error === 'object') {
    const record = error as Record<string, unknown>

    const extensions =
      typeof record.extensions === 'object' && record.extensions !== null
        ? (record.extensions as Record<string, unknown>)
        : undefined

    const codeCandidate = record.code ?? extensions?.code
    const code = typeof codeCandidate === 'string' && codeCandidate.trim() ? codeCandidate.trim() : undefined

    const originalError =
      typeof extensions?.originalError === 'object' && extensions.originalError !== null
        ? (extensions.originalError as Record<string, unknown>)
        : undefined

    const rawCandidate =
      typeof record.rawMessage === 'string' && record.rawMessage.trim()
        ? record.rawMessage
        : typeof record.message === 'string' && record.message.trim()
          ? record.message
          : typeof originalError?.message === 'string' && originalError.message.trim()
            ? originalError.message
            : Array.isArray(originalError?.message)
              ? originalError.message.filter((item): item is string => typeof item === 'string').join(', ')
              : undefined

    return { code, rawMessage: rawCandidate }
  }

  return {}
}

/**
 * Translates and sanitizes any thrown API, GraphQL, network, or unknown error
 * into a clean Spanish string safe to render in UI toasts and alerts.
 */
export const translateApiError = (error: unknown, fallbackMessage?: string): string => {
  const fallback = fallbackMessage?.trim() || DEFAULT_API_ERROR_MESSAGE
  const { code, rawMessage } = extractErrorInfo(error)

  // 1. Always mask 5xx / internal server errors regardless of raw message
  if (code && MASKED_SERVER_CODES.has(code)) {
    logDiagnosticIfDev(`Masked server error (${code})`, error)

    return GENERIC_SERVER_ERROR_MESSAGE
  }

  if (code && MASKED_UNAVAILABLE_CODES.has(code)) {
    logDiagnosticIfDev(`Masked unavailable error (${code})`, error)

    return SERVICE_UNAVAILABLE_MESSAGE
  }

  // 2. Always map transport / GraphQL syntax codes to safe Spanish messages
  if (code && ALWAYS_MAPPED_CODES.has(code)) {
    return CODE_MESSAGES[code]
  }

  // 3. Try translating known English messages (class-validator, Supabase, Nest defaults, fetch)
  if (rawMessage) {
    const translatedEnglish = translateEnglishMessage(rawMessage)

    if (translatedEnglish) {
      return translatedEnglish
    }
  }

  // 4. Inspect raw message for technical leaks before deciding whether to preserve it
  if (rawMessage) {
    const sanitized = sanitizeErrorMessage(rawMessage)

    if (!sanitized) {
      logDiagnosticIfDev('Sanitized technical error message', error)

      if (code && CODE_MESSAGES[code]) {
        return CODE_MESSAGES[code]
      }

      return fallback
    }

    // Preserve clean Spanish domain/validation messages unless it's an HTTP status wrapper
    if (!/^Error HTTP en servidor:/i.test(sanitized)) {
      return sanitized
    }
  }

  // 5. Fallback to canonical code dictionary if present
  if (code && CODE_MESSAGES[code]) {
    return CODE_MESSAGES[code]
  }

  // 6. Final fallback for empty/unmapped errors
  if (error !== null && error !== undefined) {
    logDiagnosticIfDev('Fallback for unmapped error', error)
  }

  return fallback
}
