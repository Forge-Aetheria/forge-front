import { defineConfig } from '@playwright/test'
import { baseConfig } from './playwright.config'

const PORT = process.env.PORT || 3000
const BASE_URL = process.env.NEXT_PUBLIC_APP_URL || `http://localhost:${PORT}`
const UPSTREAM_PORT = Number(PORT) + 1
const UPSTREAM_URL = `http://127.0.0.1:${UPSTREAM_PORT}`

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
  webServer: [
    {
      command: `node tests/e2e/mock/helpers/session-restore-upstream.mjs ${UPSTREAM_PORT}`,
      url: `${UPSTREAM_URL}/health`,
      reuseExistingServer: !process.env.CI
    },
    {
      command: 'npm run dev',
      url: BASE_URL,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: {
        NEXT_PUBLIC_ENABLE_E2E_MOCKS: 'true',
        NEXT_PUBLIC_GRAPHQL_ENDPOINT: `${UPSTREAM_URL}/graphql`,
        PORT: String(PORT)
      }
    }
  ]
})
