import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import type { Page } from '@playwright/test'
import { expect } from '@playwright/test'

import { E2E_ADMIN, E2E_FIXTURES, E2E_TENANT } from './fixtures-data'

export const VIEW_ASSERTIONS_FILE = join(
  process.cwd(),
  'tests',
  'e2e',
  'live',
  'coverage',
  'views.assertions.json'
)

export type FixtureKey = keyof typeof E2E_FIXTURES | 'adminEmail' | 'adminName' | 'tenantName'

export interface DataAssertion {
  type: 'data'
  fixtureKey?: FixtureKey
  expected?: string
}

export interface EmptyAssertion {
  type: 'empty'

  /** Visible empty-state marker expected on the rendered view. */
  pattern: string

  /** Why this view legitimately has no seeded data. */
  reason: string
}

export interface CoveredByAssertion {
  type: 'coveredBy'
  coveredBy: string
  reason: string
}

export type ViewAssertion = DataAssertion | EmptyAssertion | CoveredByAssertion

export interface ViewAssertionsManifest {
  version: number
  views: Record<string, ViewAssertion>
}

export function loadViewAssertions(): ViewAssertionsManifest {
  return JSON.parse(readFileSync(VIEW_ASSERTIONS_FILE, 'utf8')) as ViewAssertionsManifest
}

export function resolveFixture(key?: FixtureKey, expected?: string): string {
  if (expected !== undefined) return expected

  switch (key) {
    case 'adminEmail':
      return E2E_ADMIN.email
    case 'adminName':
      return E2E_ADMIN.name
    case 'tenantName':
      return E2E_TENANT.name
    default:
      if (key === undefined) throw new Error('A data assertion needs fixtureKey or expected')
      
return E2E_FIXTURES[key]
  }
}

export function assertionIssue(assertion: ViewAssertion | undefined): string | null {
  if (assertion === undefined) return 'missing assertion entry'

  if (assertion.type === 'data') {
    return assertion.fixtureKey === undefined && assertion.expected === undefined
      ? 'data assertion needs fixtureKey or expected'
      : null
  }

  if (assertion.type === 'empty') {
    if (!assertion.pattern?.trim()) return 'empty assertion needs a pattern'
    if (!assertion.reason?.trim()) return 'empty assertion needs a justification reason'
    
return null
  }

  if (assertion.type === 'coveredBy') {
    return assertion.coveredBy?.trim() ? null : 'coveredBy assertion needs a spec reference'
  }

  
return 'unknown assertion type'
}

/** Asserts that a covered view renders its declared backend datum or justified empty state. */
export async function assertViewExpectation(
  page: Page,
  path: string,
  assertion: ViewAssertion
): Promise<void> {
  if (assertion.type === 'data') {
    const value = resolveFixture(assertion.fixtureKey, assertion.expected)
    const matches = page.getByText(value, { exact: false })
    const deadline = Date.now() + 15_000
    let visible = false

    while (!visible && Date.now() < deadline) {
      const count = await matches.count()

      for (let index = 0; index < count; index += 1) {
        if (await matches.nth(index).isVisible().catch(() => false)) {
          visible = true
          break
        }
      }

      if (!visible) await page.waitForTimeout(250)
    }

    expect(visible, `${path} must render backend datum "${value}" in a visible element`).toBe(true)

    return
  }

  if (assertion.type === 'empty') {
    const bodyText = await page.locator('body').innerText().catch(() => '')

    expect(
      bodyText.toLowerCase(),
      `${path} must render its justified empty state ("${assertion.pattern}")`
    ).toContain(assertion.pattern.toLowerCase())
    
return
  }

  throw new Error(`${path} is covered by ${assertion.coveredBy}; it must not be asserted by the smoke`)
}
