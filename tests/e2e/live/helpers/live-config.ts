import { join } from 'node:path'

export const LIVE_APP_PORT = Number(process.env.E2E_APP_PORT ?? 3100)
export const LIVE_APP_ORIGIN = process.env.E2E_APP_ORIGIN ?? `http://localhost:${LIVE_APP_PORT}`
export const LIVE_ENDPOINT = process.env.E2E_GRAPHQL_ENDPOINT ?? 'http://127.0.0.1:4010/graphql'

export const FRONT_DIR = process.cwd()
export const BACKEND_DIR = join(FRONT_DIR, '..', 'forge-backend')
export const LIVE_STATE_FILE = join(FRONT_DIR, 'tests', 'e2e', 'live', '.state.json')
export const LIVE_BACKEND_LOG = join(FRONT_DIR, 'tests', 'e2e', 'live', '.backend.log')
export const LIVE_STORAGE_STATE = join(FRONT_DIR, 'tests', 'e2e', 'live', '.auth', 'admin.json')
