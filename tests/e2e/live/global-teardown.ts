import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'

import { LIVE_STATE_FILE } from './helpers/live-config'

interface LiveState {
  endpoint: string
  managed: boolean
  pid?: number
}

function stopBackend(pid: number): void {
  try {
    process.kill(pid, 'SIGINT')
  } catch {
    return
  }

  const deadline = Date.now() + 20_000

  while (Date.now() < deadline) {
    try {
      process.kill(pid, 0)
    } catch {
      return
    }

    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250)
  }

  try {
    process.kill(pid, 'SIGKILL')
  } catch {
    // Already gone.
  }
}

export default async function globalTeardown(): Promise<void> {
  if (existsSync(LIVE_STATE_FILE)) {
    const state = JSON.parse(readFileSync(LIVE_STATE_FILE, 'utf8')) as LiveState

    if (state.managed && typeof state.pid === 'number') {
      stopBackend(state.pid)
      console.log('[live-teardown] stopped the managed live backend')
    }
  }

  if (process.env.E2E_SKIP_COVERAGE === '1') {
    console.log('[live-teardown] coverage gate skipped (E2E_SKIP_COVERAGE=1)')

    return
  }

  const result = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'e2e:coverage'], {
    stdio: 'inherit',
    shell: process.platform === 'win32'
  })

  if ((result.status ?? 1) !== 0) {
    throw new Error('Live E2E coverage gate failed')
  }
}
