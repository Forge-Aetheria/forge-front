import { existsSync, readFileSync } from 'node:fs'

import { E2E_ADMIN, E2E_TENANT } from './fixtures-data'
import { LIVE_ENDPOINT, LIVE_STORAGE_STATE } from './live-config'

export { LIVE_ENDPOINT }

/** Reads the access token written by the live auth setup project. */
export function storedAccessToken(): string {
  if (!existsSync(LIVE_STORAGE_STATE)) {
    throw new Error(`Live storageState is missing at ${LIVE_STORAGE_STATE}; run the live-setup project`)
  }

  const state = JSON.parse(readFileSync(LIVE_STORAGE_STATE, 'utf8')) as {
    origins?: Array<{ localStorage?: Array<{ name: string; value: string }> }>
    cookies?: Array<{ name: string; value: string }>
  }

  for (const origin of state.origins ?? []) {
    for (const item of origin.localStorage ?? []) {
      if (item.name === 'foundly_auth_session') {
        const session = JSON.parse(item.value) as { accessToken?: string }

        if (session.accessToken) return session.accessToken
      }
    }
  }

  const cookie = (state.cookies ?? []).find(entry => entry.name === 'foundly_access_token')

  if (cookie?.value) return cookie.value
  throw new Error('Live storageState does not contain an access token')
}

/** Authenticated GraphQL call using the live storageState token. */
export async function liveGraphql<T>(query: string, variables?: Record<string, unknown>): Promise<T> {
  return graphqlRequest<T>(query, variables, storedAccessToken())
}

export const SIGN_IN_MUTATION = `
  mutation LiveSignIn($input: IniciarSesionInput!) {
    signIn(input: $input) {
      accessToken
      refreshToken
      tokenType
      expiresIn
      expiresAt
    }
  }
`

export const ME_QUERY = `
  query LiveMe {
    me { id email name tenantId tenantName roles }
  }
`

interface GraphQlResponse<T> {
  data?: T
  errors?: Array<{ message: string; extensions?: { code?: string } }>
}

export interface LiveSession {
  accessToken: string
  refreshToken: string
  tokenType: string
  expiresIn: number
  expiresAt: number
}

export interface LiveUser {
  id: string
  email: string
  name: string
  tenantId: string
  tenantName: string
  roles: string[]
}

export async function graphqlRequest<T>(
  query: string,
  variables?: Record<string, unknown>,
  token?: string
): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }

  if (token) headers.Authorization = `Bearer ${token}`

  const response = await fetch(LIVE_ENDPOINT, {
    method: 'POST',
    headers,
    body: JSON.stringify({ query, variables })
  })

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} from ${LIVE_ENDPOINT}`)
  }

  const payload = (await response.json()) as GraphQlResponse<T>

  if (payload.errors && payload.errors.length > 0) {
    throw new Error(payload.errors.map(error => error.message).join('; '))
  }

  if (!payload.data) throw new Error('Empty GraphQL response')

  return payload.data
}

export async function signInLive(): Promise<LiveSession> {
  const data = await graphqlRequest<{ signIn: LiveSession }>(SIGN_IN_MUTATION, {
    input: { email: E2E_ADMIN.email, password: E2E_ADMIN.password }
  })

  return data.signIn
}

export async function meLive(token: string): Promise<LiveUser> {
  const data = await graphqlRequest<{ me: LiveUser }>(ME_QUERY, undefined, token)

  return data.me
}

export function assertSeededIdentity(user: LiveUser): void {
  if (user.email !== E2E_ADMIN.email || user.tenantId !== E2E_TENANT.id) {
    throw new Error(
      `Unexpected live identity: expected ${E2E_ADMIN.email}@${E2E_TENANT.id}, got ${user.email}@${user.tenantId}`
    )
  }
}

const OPERATION_REGEX = /\b(query|mutation)\s+([A-Za-z_][A-Za-z0-9_]*)/

export function extractOperation(query: string): { type: 'query' | 'mutation'; name: string } | null {
  const match = query.match(OPERATION_REGEX)

  if (!match) return null

  return { type: match[1] as 'query' | 'mutation', name: match[2] }
}
