import { test as base, expect, type Page } from '@playwright/test'

import { recordOperation } from './coverage-store'
import { extractOperation } from './graphql'

const IGNORED_CONSOLE_ERRORS = [
  'Download the React DevTools',
  'React DevTools',
  'Failed to load resource: the server responded with a status of 404 (Not Found)'
]

function isIgnoredConsoleError(message: string): boolean {
  return IGNORED_CONSOLE_ERRORS.some(pattern => message.includes(pattern))
}

interface LiveGuardFixtures {
  liveGuard: void
}

/**
 * Live E2E guard: records executed GraphQL operations and fails the test on
 * GraphQL `errors[]`, HTTP 5xx, `console.error` or `pageerror`.
 */
export const test = base.extend<LiveGuardFixtures>({
  liveGuard: [
    async ({ page }, use) => {
      const errors: string[] = []
      const pending: Promise<void>[] = []

      page.on('pageerror', error => {
        errors.push(`pageerror: ${error.message}`)
      })
      page.on('console', message => {
        if (message.type() !== 'error') return
        const text = message.text()

        if (!isIgnoredConsoleError(text)) errors.push(`console.error: ${text}`)
      })
      page.on('request', request => {
        if (request.method() !== 'POST' || !request.url().includes('/graphql')) return

        try {
          const body = request.postDataJSON() as { query?: string } | null

          if (body?.query) {
            const operation = extractOperation(body.query)

            if (operation) recordOperation(operation.name)
          }
        } catch {
          // Non-JSON bodies are ignored.
        }
      })
      page.on('response', response => {
        pending.push(
          (async () => {
            if (response.status() >= 500) {
              errors.push(`HTTP ${response.status()}: ${response.url()}`)
            }

            if (!response.url().includes('/graphql')) return

            try {
              const payload = (await response.json()) as { errors?: Array<{ message: string }> }

              if (payload.errors && payload.errors.length > 0) {
                errors.push(`GraphQL error: ${payload.errors.map(error => error.message).join('; ')}`)
              }
            } catch {
              // Body was not JSON; the HTTP status check above still applies.
            }
          })()
        )
      })

      await use()

      try {
        await assertNoMsw(page)
      } catch (error) {
        errors.push(error instanceof Error ? error.message : String(error))
      }

      await Promise.all(pending)

      if (errors.length > 0) {
        throw new Error(`Live guard detected errors:\n- ${errors.join('\n- ')}`)
      }
    },
    { auto: true }
  ]
})

export { expect }

/** Fails if MSW's service worker is controlling the page in live mode. */
export async function assertNoMsw(page: Page): Promise<void> {
  const scriptUrls = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return ''
    const registrations = await navigator.serviceWorker.getRegistrations()

    return registrations
      .map(registration => registration.active?.scriptURL ?? registration.waiting?.scriptURL ?? '')
      .join(',')
  })

  if (scriptUrls.includes('mockServiceWorker.js')) {
    throw new Error('MSW service worker is active in live mode (NEXT_PUBLIC_ENABLE_E2E_MOCKS must be false)')
  }
}
