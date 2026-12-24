import { REFRESH_SESSION_MUTATION } from '@/graphql/auth.gql'
import { readAccessSession } from '@/libs/authCookies'
import type { AuthSession } from '@/types/authTypes'

const GRAPHQL_ENDPOINT = process.env.NEXT_PUBLIC_GRAPHQL_ENDPOINT || 'http://localhost:4000/graphql'

type ServerRefreshResult =
  | { status: 'refreshed'; session: AuthSession }
  | { status: 'unauthenticated' }
  | { status: 'unavailable' }

export async function rotateAuthSession(refreshToken: string | undefined): Promise<ServerRefreshResult> {
  if (!refreshToken) return { status: 'unauthenticated' }

  try {
    const upstream = await fetch(GRAPHQL_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: REFRESH_SESSION_MUTATION,
        variables: { input: { refreshToken } }
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(8000)
    })

    if (!upstream.ok) {
      return { status: upstream.status >= 500 || upstream.status === 429 ? 'unavailable' : 'unauthenticated' }
    }

    const payload = (await upstream.json()) as {
      data?: { refreshSession?: AuthSession }
      errors?: { extensions?: { code?: string } }[]
    }

    if (payload.errors?.length) {
      const rejected = payload.errors.some(({ extensions }) =>
        extensions?.code === 'INVALID_OR_EXPIRED_TOKEN' || extensions?.code === 'UNAUTHENTICATED'
      )

      return { status: rejected ? 'unauthenticated' : 'unavailable' }
    }

    const session = payload.data?.refreshSession

    if (!session?.refreshToken || !readAccessSession(session.accessToken)) {
      return { status: 'unavailable' }
    }

    return { status: 'refreshed', session }
  } catch {
    return { status: 'unavailable' }
  }
}
