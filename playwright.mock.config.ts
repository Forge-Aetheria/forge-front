import { defineConfig } from '@playwright/test'
import { baseConfig } from './playwright.config'

const PORT = process.env.PORT || 3000
const BASE_URL = process.env.NEXT_PUBLIC_APP_URL || `http://localhost:${PORT}`

/**
 * Mock E2E mode (TICK-085): MSW intercepts all GraphQL; no backend, database
 * or Redis is required. This is the fast regression layer.
 */
export default defineConfig({
  ...baseConfig,
  testDir: './tests/e2e/mock',
  use: {
    ...baseConfig.use,
    baseURL: BASE_URL
  },
  webServer: {
    command: 'npm run dev',
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      NEXT_PUBLIC_ENABLE_E2E_MOCKS: 'true',
      PORT: String(PORT)
    }
  }
})
