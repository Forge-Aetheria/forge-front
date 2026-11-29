import viewsManifest from './coverage/views.manifest.json'
import viewsAllowlist from './coverage/views.allowlist.json'
import { expect, test } from './helpers/fixtures'
import { recordView } from './helpers/coverage-store'
import { resolveRoute } from './helpers/routes'
import {
  assertViewExpectation,
  assertionIssue,
  loadViewAssertions
} from './helpers/view-assertions'

const allowlisted = new Set((viewsAllowlist as { entries: Array<{ path: string }> }).entries.map(entry => entry.path))
const assertions = loadViewAssertions().views

const routes = (viewsManifest as { routes: Array<{ path: string }> }).routes
  .map(route => route.path)
  .filter(path => !allowlisted.has(path))

test.describe('Live views smoke', () => {
  for (const manifestPath of routes) {
    const target = resolveRoute(manifestPath)
    const assertion = assertions[manifestPath]

    test(`${manifestPath} renders real backend data`, { tag: ['@view'] }, async ({ page }) => {
      const issue = assertionIssue(assertion)

      expect(issue, `${manifestPath} expectation is invalid: ${issue ?? ''}`).toBeNull()

      if (assertion === undefined) {
        throw new Error(`${manifestPath} has no declared data assertion or justified empty state`)
      }

      if (assertion.type === 'coveredBy') {
        test.skip(true, `Covered by ${assertion.coveredBy}: ${assertion.reason}`)

        return
      }

      if (target === null) {
        throw new Error(`${manifestPath} has no deterministic fixture mapping and no coveredBy spec`)
      }

      const response = await page.goto(target, { waitUntil: 'domcontentloaded' })

      expect(response?.status() ?? 200).toBeLessThan(500)

      await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {
        // Pages with polling/websockets may never reach networkidle; the
        // assertions below still validate the rendered result.
      })

      const currentPath = new URL(page.url()).pathname

      expect(currentPath, 'authenticated route must not redirect to /login').not.toBe('/login')

      await expect(page.locator('body')).toBeVisible()

      const bodyText = await page
        .locator('body')
        .innerText()
        .catch(() => '')

      expect(bodyText).not.toMatch(/Application error|Unhandled Runtime Error/i)

      await assertViewExpectation(page, manifestPath, assertion)

      recordView(manifestPath)
    })
  }
})
