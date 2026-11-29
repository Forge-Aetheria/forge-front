import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

import { test as setup, expect } from '@playwright/test'

import { assertSeededIdentity, meLive, signInLive } from './helpers/graphql'
import { LIVE_APP_ORIGIN, LIVE_STORAGE_STATE } from './helpers/live-config'

setup('authenticate against the live backend', async ({ baseURL }) => {
  const session = await signInLive()
  const user = await meLive(session.accessToken)

  assertSeededIdentity(user)

  expect(session.accessToken.length).toBeGreaterThan(0)
  expect(user.email).toBe('e2e-admin@forge.test')

  const origin = baseURL ?? LIVE_APP_ORIGIN
  const hostname = new URL(origin).hostname

  const storageState = {
    cookies: [
      {
        name: 'foundly_access_token',
        value: session.accessToken,
        domain: hostname,
        path: '/',
        expires: session.expiresAt ?? -1,
        httpOnly: false,
        secure: origin.startsWith('https://'),
        sameSite: 'Lax' as const
      }
    ],
    origins: [
      {
        origin,
        localStorage: [
          { name: 'foundly_auth_session', value: JSON.stringify(session) },
          { name: 'foundly_auth_user', value: JSON.stringify(user) }
        ]
      }
    ]
  }

  mkdirSync(dirname(LIVE_STORAGE_STATE), { recursive: true })
  writeFileSync(LIVE_STORAGE_STATE, `${JSON.stringify(storageState, null, 2)}\n`, 'utf8')
  console.log(`[live-auth] storageState written for ${user.email}`)
})
