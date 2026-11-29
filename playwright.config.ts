import { defineConfig, devices } from '@playwright/test'

/**
 * Shared Playwright base (TICK-085).
 *
 * Mode-specific configuration lives in `playwright.mock.config.ts` and
 * `playwright.live.config.ts`. This base intentionally holds no `webServer`,
 * `testDir` or backend URL so both modes cannot share traffic by accident.
 */
export const baseConfig = {
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: 'list' as const,
  timeout: 45_000,
  use: {
    trace: 'on-first-retry' as const,
    screenshot: 'only-on-failure' as const,
    video: 'retain-on-failure' as const
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] }
    }
  ]
}

// Backwards-compatible default: the fast mock suite (old `npm run test:e2e`).
export default defineConfig({
  ...baseConfig,
  testDir: './tests/e2e/mock'
})
