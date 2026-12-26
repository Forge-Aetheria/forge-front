// Cliente GraphQL nativo y ligero para forge-front
import {
  hasRegisteredAuthHandlers,
  notifySessionExpired,
  requestSessionRefresh
} from './authSessionCoordinator'
import { translateApiError } from '../utils/apiErrorTranslator'

const configuredEndpoint = process.env.NEXT_PUBLIC_GRAPHQL_ENDPOINT
const isVercelPreview = process.env.VERCEL_ENV === 'preview'

if (!configuredEndpoint && process.env.NODE_ENV === 'production' && !isVercelPreview) {
  throw new Error(
    'NEXT_PUBLIC_GRAPHQL_ENDPOINT es obligatorio en producción; configura el endpoint de forge-backend',
  )
}

const GRAPHQL_ENDPOINT = configuredEndpoint || 'http://localhost:4000/graphql'

interface GraphQLResponse<T> {
  data?: T
  errors?: Array<{
    message: string
    extensions?: {
      code?: string
      [key: string]: unknown
    }
  }>
}

export interface RequestOptions {
  token?: string | null
  tenantId?: string | null
  elevationToken?: string | null
  timeoutMs?: number
  skipAuthRefresh?: boolean
}

export class GraphQLClientError extends Error {
  code?: string
  extensions?: Record<string, unknown>
  rawMessage?: string

  constructor(message: string, code?: string, extensions?: Record<string, unknown>, rawMessage?: string) {
    super(message)
    this.name = 'GraphQLClientError'
    this.code = code
    this.extensions = extensions
    this.rawMessage = rawMessage
  }
}

const isAuthFailureError = (err: unknown): err is GraphQLClientError =>
  err instanceof GraphQLClientError && (err.code === 'UNAUTHENTICATED' || err.code === 'HTTP_401')

const executeGraphQLAttempt = async <T, V = Record<string, unknown>>(
  query: string,
  variables: V | undefined,
  options: RequestOptions | undefined,
  token: string | null
): Promise<T> => {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json'
  }

  if (token) {
    headers['Authorization'] = `Bearer ${token}`
  }

  // Tenant ID Injection if available
  if (options?.tenantId) {
    headers['x-tenant-id'] = options.tenantId
  }

  // Platform admin elevation (TICK-051)
  if (options?.elevationToken) {
    headers['x-platform-elevation'] = options.elevationToken
  }

  const timeoutMs = options?.timeoutMs ?? 7000
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const res = await fetch(GRAPHQL_ENDPOINT, {
      method: 'POST',
      headers,
      body: JSON.stringify({ query, variables }),
      signal: controller.signal
    })

    if (!res.ok) {
      const code = `HTTP_${res.status}`
      const rawMessage = `Error HTTP en servidor: ${res.status} ${res.statusText}`

      throw new GraphQLClientError(translateApiError({ message: rawMessage, code }), code, undefined, rawMessage)
    }

    const json: GraphQLResponse<T> = await res.json()

    if (json.errors && json.errors.length > 0) {
      const unauthError = json.errors.find(error => error.extensions?.code === 'UNAUTHENTICATED')
      const targetError = unauthError ?? json.errors[0]
      const code = targetError.extensions?.code as string | undefined
      const rawMessage = targetError.message

      const message = translateApiError({
        message: rawMessage,
        code,
        extensions: targetError.extensions
      })

      throw new GraphQLClientError(message, code, targetError.extensions, rawMessage)
    }

    if (!json.data) {
      const rawMessage = 'Respuesta GraphQL vacía sin datos ni errores'

      throw new GraphQLClientError(
        'El servidor devolvió una respuesta vacía. Inténtalo de nuevo.',
        'EMPTY_RESPONSE',
        undefined,
        rawMessage
      )
    }

    return json.data
  } catch (err: unknown) {
    if (err instanceof GraphQLClientError) {
      throw err
    }

    if (err instanceof Error && err.name === 'AbortError') {
      throw new GraphQLClientError(
        translateApiError({ code: 'TIMEOUT_ERROR' }),
        'TIMEOUT_ERROR',
        undefined,
        err.message
      )
    }

    const rawMessage = err instanceof Error ? err.message : 'Error desconocido al comunicar con el backend'

    throw new GraphQLClientError(
      translateApiError({ message: rawMessage, code: 'NETWORK_ERROR' }),
      'NETWORK_ERROR',
      undefined,
      rawMessage
    )
  } finally {
    clearTimeout(timer)
  }
}

export const executeGraphQL = async <T, V = Record<string, unknown>>(
  query: string,
  variables?: V,
  options?: RequestOptions
): Promise<T> => {
  const initialToken = options?.token !== undefined ? options.token : getStoredAccessToken()

  const canRefresh =
    options?.skipAuthRefresh !== true &&
    options?.token !== null &&
    Boolean(initialToken) &&
    hasRegisteredAuthHandlers()

  try {
    return await executeGraphQLAttempt<T, V>(query, variables, options, initialToken)
  } catch (err: unknown) {
    if (!canRefresh || !isAuthFailureError(err)) {
      throw err
    }

    const outcome = await requestSessionRefresh()

    if (outcome.status === 'refreshed' && outcome.session.accessToken) {
      try {
        return await executeGraphQLAttempt<T, V>(query, variables, options, outcome.session.accessToken)
      } catch (retryErr: unknown) {
        if (isAuthFailureError(retryErr)) {
          notifySessionExpired()
        }

        throw retryErr
      }
    }

    if (outcome.status === 'transient_error') {
      throw new GraphQLClientError(
        translateApiError({ message: outcome.message, code: outcome.code }),
        outcome.code,
        undefined,
        outcome.message
      )
    }

    notifySessionExpired()
    throw err
  }
}

const getStoredAccessToken = (): string | null => {
  if (typeof window === 'undefined') return null

  try {
    const raw = localStorage.getItem('foundly_auth_session')

    if (!raw) return null

    const session = JSON.parse(raw)

    return session?.accessToken || null
  } catch {
    return null
  }
}
