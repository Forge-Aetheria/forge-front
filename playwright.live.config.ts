import { defineConfig, devices } from '@playwright/test'
import { baseConfig } from './playwright.config'
import {
  LIVE_APP_ORIGIN,
  LIVE_APP_PORT,
  LIVE_ENDPOINT,
  LIVE_STORAGE_STATE
} from './tests/e2e/live/helpers/live-config'

/**
 * Live E2E mode (TICK-085): real Next.js server + real forge-backend.
 * MSW is disabled and all GraphQL goes to the deterministic live environment
 * produced by TICK-084.
 */
export default defineConfig({
  ...baseConfig,
  testDir: './tests/e2e/live',
  timeout: 90_000,
  globalSetup: './tests/e2e/live/global-setup.ts',
  globalTeardown: './tests/e2e/live/global-teardown.ts',
  use: {
    ...baseConfig.use,
    baseURL: LIVE_APP_ORIGIN
  },
  projects: [
    {
      name: 'live-setup',
      testMatch: /auth\.setup\.ts$/,
      use: { ...devices['Desktop Chrome'], baseURL: LIVE_APP_ORIGIN }
    },
    {
      name: 'live-chromium',
      dependencies: ['live-setup'],
      testIgnore: /auth\.setup\.ts$/,
      use: {
        ...devices['Desktop Chrome'],
        baseURL: LIVE_APP_ORIGIN,
        storageState: LIVE_STORAGE_STATE
      }
    }
  ],
  webServer: {
    command: 'npm run dev',
    url: LIVE_APP_ORIGIN,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    env: {
      PORT: String(LIVE_APP_PORT),
      NEXT_PUBLIC_APP_URL: LIVE_APP_ORIGIN,
      NEXT_PUBLIC_ENABLE_E2E_MOCKS: 'false',
      NEXT_PUBLIC_GRAPHQL_ENDPOINT: LIVE_ENDPOINT
    }
  }
})
