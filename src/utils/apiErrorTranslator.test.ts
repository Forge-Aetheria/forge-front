import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'

import {
  DEFAULT_API_ERROR_MESSAGE,
  sanitizeErrorMessage,
  translateApiError
} from './apiErrorTranslator'

const originalNodeEnv = process.env.NODE_ENV
const originalConsoleError = console.error

afterEach(() => {
  ;(process.env as Record<string, string | undefined>).NODE_ENV = originalNodeEnv
  console.error = originalConsoleError
})

describe('apiErrorTranslator (TICK-112)', () => {
  it('translates canonical GraphQL/IAM error codes to clean Spanish messages', () => {
    assert.equal(
      translateApiError({ code: 'FORBIDDEN', message: 'Forbidden resource' }),
      'No tienes permisos para realizar esta acción.'
    )
    assert.equal(
      translateApiError({ code: 'UNAUTHENTICATED', message: 'Unauthorized' }),
      'Tu sesión ha expirado o no es válida. Inicia sesión nuevamente.'
    )
    assert.equal(
      translateApiError({ code: 'NOT_FOUND', message: 'Not Found' }),
      'No se encontró el recurso solicitado.'
    )
    assert.equal(
      translateApiError({ code: 'RATE_LIMITED', message: 'Too Many Requests' }),
      'Demasiadas solicitudes en poco tiempo. Espera unos segundos e inténtalo de nuevo.'
    )
    assert.equal(
      translateApiError({ code: 'INVALID_CREDENTIALS', message: 'Invalid login credentials' }),
      'Correo electrónico o contraseña incorrectos.'
    )
    assert.equal(
      translateApiError({ code: 'TIMEOUT_ERROR', message: 'The operation was aborted' }),
      'La solicitud tardó demasiado en responder. Verifica tu conexión e inténtalo de nuevo.'
    )
    assert.equal(
      translateApiError({ code: 'NETWORK_ERROR', message: 'Failed to fetch' }),
      'No fue posible conectar con el servidor. Verifica tu conexión a internet.'
    )
  })

  it('uses the canonical Spanish message for BCV provider failures', () => {
    const code = 'BCV_PROVIDER_UNAVAILABLE'
    const expected = 'No se pudo obtener la tasa oficial del BCV. Inténtalo de nuevo más tarde.'

    assert.equal(translateApiError({ code, message: 'Provider transport timed out' }), expected)
    assert.equal(
      translateApiError({
        message: 'Unexpected status from upstream rate provider',
        extensions: { code }
      }),
      expected
    )
  })

  it('always masks 5xx / INTERNAL_SERVER_ERROR payloads and strips Prisma/SQL leaks', () => {
    console.error = () => {}

    const result = translateApiError({
      code: 'INTERNAL_SERVER_ERROR',
      message: 'PrismaClientKnownRequestError: Unique constraint failed on the fields: (email)'
    })

    assert.equal(result, 'Error interno del servidor. Inténtalo de nuevo más tarde.')
    assert.ok(!result.includes('PrismaClient'))
    assert.ok(!result.includes('Unique constraint'))

    const unavailable = translateApiError({
      code: 'HTTP_503',
      message: 'Error HTTP en servidor: 503 Service Unavailable'
    })

    assert.equal(unavailable, 'El servicio no está disponible temporalmente. Inténtalo de nuevo en unos momentos.')
  })

  it('translates English class-validator and Supabase Auth messages', () => {
    assert.equal(
      translateApiError({ code: 'BAD_USER_INPUT', message: 'email must be an email' }),
      'El campo correo electrónico debe ser un correo electrónico válido.'
    )
    assert.equal(
      translateApiError({
        code: 'BAD_USER_INPUT',
        message: 'password must be longer than or equal to 8 characters'
      }),
      'El campo contraseña debe tener al menos 8 caracteres.'
    )
    assert.equal(
      translateApiError({
        code: 'BAD_USER_INPUT',
        message: 'email must be an email, name should not be empty'
      }),
      'El campo correo electrónico debe ser un correo electrónico válido. El campo nombre es obligatorio.'
    )
    assert.equal(
      translateApiError(new Error('User already registered')),
      'Ya existe un usuario registrado con ese correo electrónico.'
    )
    assert.equal(
      translateApiError(new Error('Password should be at least 8 characters')),
      'La contraseña debe tener al menos 8 caracteres.'
    )
  })

  it('preserves clean Spanish domain and validation messages from forge-backend', () => {
    assert.equal(
      translateApiError({
        code: 'OVER_RECEIPT',
        message: 'La cantidad recibida excede lo pendiente'
      }),
      'La cantidad recibida excede lo pendiente'
    )
    assert.equal(
      translateApiError({
        code: 'BAD_USER_INPUT',
        message: 'El nombre del rol ya existe en esta empresa.'
      }),
      'El nombre del rol ya existe en esta empresa.'
    )
  })

  it('sanitizes technical leaks (stack traces, SQL, GraphQL AST) and uses contextual fallback', () => {
    console.error = () => {}

    assert.equal(
      sanitizeErrorMessage('TypeError: Cannot read properties of undefined (reading "id")'),
      null
    )
    assert.equal(
      sanitizeErrorMessage('SELECT * FROM users WHERE id = 1'),
      null
    )
    assert.equal(
      sanitizeErrorMessage('Cannot query field "foo" on type "Query".'),
      null
    )
    assert.equal(
      sanitizeErrorMessage('Something failed\n    at Service.run (/app/src/service.ts:42:11)'),
      null
    )

    assert.equal(
      translateApiError(
        new Error('TypeError: Cannot read properties of null'),
        'No se pudo guardar el registro.'
      ),
      'No se pudo guardar el registro.'
    )
  })

  it('handles null, undefined, empty strings, and unknown values safely', () => {
    assert.equal(translateApiError(null), DEFAULT_API_ERROR_MESSAGE)
    assert.equal(translateApiError(undefined, 'Fallback personalizado.'), 'Fallback personalizado.')
    assert.equal(translateApiError('   ', 'Fallback vacío.'), 'Fallback vacío.')
    assert.equal(translateApiError(12345, 'Fallback numérico.'), 'Fallback numérico.')
  })

  it('logs diagnostics in non-production and suppresses console.error in production', () => {
    let calls = 0

    console.error = () => {
      calls += 1
    }

    ;(process.env as Record<string, string | undefined>).NODE_ENV = 'development'
    translateApiError({ code: 'INTERNAL_SERVER_ERROR', message: 'secret trace' })
    assert.equal(calls, 1)

    ;(process.env as Record<string, string | undefined>).NODE_ENV = 'production'
    translateApiError({ code: 'INTERNAL_SERVER_ERROR', message: 'secret trace' })
    assert.equal(calls, 1)
  })
})

describe('apiErrorTranslator IAM validation (TICK-115)', () => {
  it('translates the permission array maximum', () => {
    const result = translateApiError({
      code: 'BAD_USER_INPUT',
      message: 'permissionIds must contain no more than 100 elements'
    })

    assert.match(result, /permisos/)
    assert.match(result, /\b100\b/)
    assert.doesNotMatch(result, /must contain no more than/)
  })

  it('translates the role array maximum', () => {
    const result = translateApiError({
      code: 'BAD_USER_INPUT',
      message: 'roleIds must contain no more than 500 elements'
    })

    assert.match(result, /roles/)
    assert.match(result, /\b500\b/)
    assert.doesNotMatch(result, /must contain no more than/)
  })

  it('translates both array maximums in an aggregated message', () => {
    const result = translateApiError({
      code: 'BAD_USER_INPUT',
      message: 'permissionIds must contain no more than 100 elements, roleIds must contain no more than 500 elements'
    })

    assert.match(result, /permisos[^.]*\b100\b/)
    assert.match(result, /roles[^.]*\b500\b/)
    assert.doesNotMatch(result, /permissionIds|roleIds|must contain no more than|\belements\b/)
  })

  it('translates the array minimum', () => {
    const result = translateApiError({ code: 'BAD_USER_INPUT', message: 'lines must contain at least 1 elements' })

    assert.match(result, /al menos 1\b/)
  })

  it('translates the requirement for unique roles', () => {
    const result = translateApiError({ code: 'BAD_USER_INPUT', message: "All roleIds's elements must be unique" })

    assert.match(result, /roles/)
    assert.match(result, /deben ser únicos/)
  })

  it('translates a regular expression constraint for a known field', () => {
    const result = translateApiError({
      code: 'BAD_USER_INPUT',
      message: 'email must match /^[^@]+@[^@]+$/ regular expression'
    })

    assert.match(result, /correo electrónico/)
    assert.doesNotMatch(result, /regular expression/)
  })

  it('translates a per-element UUID constraint', () => {
    const result = translateApiError({ code: 'BAD_USER_INPUT', message: 'each value in permissionIds must be a UUID' })

    assert.match(result, /permisos/)
    assert.doesNotMatch(result, /each value in/)
  })

  it('preserves a Spanish validation message verbatim', () => {
    const message = 'El nombre del rol es obligatorio.'

    assert.equal(translateApiError({ code: 'BAD_USER_INPUT', message }), message)
  })
})
