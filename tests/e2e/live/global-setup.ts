import { spawn, type ChildProcess } from 'node:child_process'
import { openSync, writeFileSync } from 'node:fs'

import { resetCoverage } from './helpers/coverage-store'
import { BACKEND_DIR, LIVE_APP_ORIGIN, LIVE_BACKEND_LOG, LIVE_ENDPOINT, LIVE_STATE_FILE } from './helpers/live-config'

interface LiveState {
  endpoint: string
  managed: boolean
  pid?: number
  appOrigin: string
  startedAt: string
}

const HEALTH_QUERY = JSON.stringify({ query: '{ health { status databaseStatus } }' })
const DEFAULT_TIMEOUT_MS = 240_000

async function isHealthy(endpoint: string): Promise<boolean> {
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: HEALTH_QUERY
    })

    if (!response.ok) return false

    const payload = (await response.json()) as {
      data?: { health?: { status?: string; databaseStatus?: string } }
    }

    return payload.data?.health?.status === 'OK' && payload.data?.health?.databaseStatus === 'OK'
  } catch {
    return false
  }
}

async function waitForHealth(endpoint: string, child: ChildProcess | null): Promise<void> {
  const deadline = Date.now() + Number(process.env.E2E_LIVE_TIMEOUT_MS ?? DEFAULT_TIMEOUT_MS)

  while (Date.now() < deadline) {
    if (await isHealthy(endpoint)) return

    if (child && child.exitCode !== null) {
      throw new Error(`The live backend exited before becoming ready (code ${child.exitCode}). See ${LIVE_BACKEND_LOG}`)
    }

    await new Promise(resolve => setTimeout(resolve, 1000))
  }

  throw new Error(`Live backend did not become healthy at ${endpoint} in time. See ${LIVE_BACKEND_LOG}`)
}

export default async function globalSetup(): Promise<void> {
  resetCoverage()

  const externalEndpoint = process.env.E2E_GRAPHQL_ENDPOINT
  let child: ChildProcess | null = null

  if (!externalEndpoint) {
    const log = openSync(LIVE_BACKEND_LOG, 'a')

    child = spawn(
      process.platform === 'win32' ? 'npm.cmd' : 'npm',
      ['run', 'e2e:live', '--', '--port=4010', `--cors-origin=${LIVE_APP_ORIGIN}`],
      {
        cwd: BACKEND_DIR,
        env: process.env,
        stdio: ['ignore', log, log],
        shell: process.platform === 'win32'
      }
    )

    child.once('error', error => {
      throw new Error(`Failed to start the live backend: ${error.message}`)
    })
  }

  await waitForHealth(externalEndpoint ?? LIVE_ENDPOINT, child)

  const state: LiveState = {
    endpoint: externalEndpoint ?? LIVE_ENDPOINT,
    managed: !externalEndpoint,
    pid: child?.pid,
    appOrigin: LIVE_APP_ORIGIN,
    startedAt: new Date().toISOString()
  }

  writeFileSync(LIVE_STATE_FILE, `${JSON.stringify(state, null, 2)}\n`, 'utf8')
  console.log(`[live-setup] backend ready at ${state.endpoint}`)
}
