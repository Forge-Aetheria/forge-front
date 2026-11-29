/**
 * Generates the live E2E coverage inventories (TICK-085).
 *
 * - Views: every `src/app/**\/page.tsx` mapped to its URL route.
 * - Operations: every `query`/`mutation` declared in `src/graphql/*.gql.ts`.
 *
 * Usage:
 *   npm run e2e:inventory            # write manifests
 *   npm run e2e:inventory -- --check # fail on drift (CI)
 */

import { readdirSync, readFileSync, statSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

const ROOT = process.cwd()
const APP_DIR = join(ROOT, 'src', 'app')
const GQL_DIR = join(ROOT, 'src', 'graphql')
const OUT_DIR = join(ROOT, 'tests', 'e2e', 'live', 'coverage')

interface ViewEntry {
  path: string
  file: string
  dynamic: boolean
  catchAll: boolean
}

interface OperationEntry {
  name: string
  type: 'query' | 'mutation'
  file: string
}

interface ViewsManifest {
  generatedAt: string
  source: string
  routes: ViewEntry[]
}

interface OperationsManifest {
  generatedAt: string
  source: string
  operations: OperationEntry[]
}

function walk(dir: string): string[] {
  const entries: string[] = []

  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)

    if (statSync(full).isDirectory()) entries.push(...walk(full))
    else entries.push(full)
  }

  return entries
}

function toPosix(value: string): string {
  return value.split(sep).join('/')
}

export function routeFromFile(file: string): ViewEntry | null {
  const rel = toPosix(relative(APP_DIR, file))

  if (!rel.endsWith('/page.tsx') && rel !== 'page.tsx') return null

  const raw = rel === 'page.tsx' ? '' : rel.slice(0, -'/page.tsx'.length)
  const segments = raw.length === 0 ? [] : raw.split('/')

  let catchAll = false
  const pathSegments: string[] = []

  for (const segment of segments) {
    if (/^\(.*\)$/.test(segment)) continue

    if (/^\[\.\.\..+\]$/.test(segment)) {
      catchAll = true
      pathSegments.push(':path*')
      continue
    }

    const dynamicMatch = segment.match(/^\[(.+)\]$/)

    if (dynamicMatch) {
      pathSegments.push(`:${dynamicMatch[1]}`)
      continue
    }

    pathSegments.push(segment)
  }

  return {
    path: `/${pathSegments.join('/')}`,
    file: toPosix(relative(ROOT, file)),
    dynamic: pathSegments.some(segment => segment.startsWith(':')),
    catchAll
  }
}

export function collectViews(): ViewEntry[] {
  return walk(APP_DIR)
    .map(routeFromFile)
    .filter((entry): entry is ViewEntry => entry !== null)
    .sort((a, b) => a.path.localeCompare(b.path))
}

export function collectOperations(): OperationEntry[] {
  const operations: OperationEntry[] = []

  for (const file of readdirSync(GQL_DIR).filter(name => name.endsWith('.gql.ts'))) {
    const full = join(GQL_DIR, file)
    const content = readFileSync(full, 'utf8')
    const regex = /\b(query|mutation)\s+([A-Za-z_][A-Za-z0-9_]*)/g
    let match: RegExpExecArray | null

    while ((match = regex.exec(content)) !== null) {
      operations.push({
        name: match[2],
        type: match[1] === 'query' ? 'query' : 'mutation',
        file: toPosix(relative(ROOT, full))
      })
    }
  }

  return operations.sort((a, b) => a.name.localeCompare(b.name))
}

function stable(value: unknown): string {
  return JSON.stringify(value, null, 2)
}

function stripGeneratedAt<T extends { generatedAt: string }>(manifest: T): Omit<T, 'generatedAt'> {
  const rest: Record<string, unknown> = { ...manifest }

  delete rest.generatedAt

  return rest as Omit<T, 'generatedAt'>
}

function writeManifest(name: string, payload: unknown): void {
  mkdirSync(OUT_DIR, { recursive: true })
  writeFileSync(join(OUT_DIR, name), `${stable(payload)}\n`, 'utf8')
}

function readManifest<T>(name: string): T | null {
  try {
    return JSON.parse(readFileSync(join(OUT_DIR, name), 'utf8')) as T
  } catch {
    return null
  }
}

function checkViews(expected: ViewsManifest): boolean {
  const current = readManifest<ViewsManifest>('views.manifest.json')

  if (!current) {
    console.error('[e2e-inventory] views.manifest.json is missing; run npm run e2e:inventory')

    return false
  }

  if (stable(stripGeneratedAt(current)) !== stable(stripGeneratedAt(expected))) {
    console.error('[e2e-inventory] views.manifest.json is out of date; run npm run e2e:inventory')

    return false
  }

  return true
}

function checkOperations(expected: OperationsManifest): boolean {
  const current = readManifest<OperationsManifest>('operations.manifest.json')

  if (!current) {
    console.error('[e2e-inventory] operations.manifest.json is missing; run npm run e2e:inventory')

    return false
  }

  if (stable(stripGeneratedAt(current)) !== stable(stripGeneratedAt(expected))) {
    console.error('[e2e-inventory] operations.manifest.json is out of date; run npm run e2e:inventory')

    return false
  }

  return true
}

export function main(argv: readonly string[] = process.argv.slice(2)): number {
  const check = argv.includes('--check')
  const generatedAt = new Date().toISOString()

  const views: ViewsManifest = {
    generatedAt,
    source: 'src/app/**/page.tsx',
    routes: collectViews()
  }

  const operations: OperationsManifest = {
    generatedAt,
    source: 'src/graphql/*.gql.ts',
    operations: collectOperations()
  }

  if (check) {
    const okViews = checkViews(views)
    const okOps = checkOperations(operations)

    if (!okViews || !okOps) return 1
    console.log(`[e2e-inventory] up to date: ${views.routes.length} views, ${operations.operations.length} operations`)

    return 0
  }

  writeManifest('views.manifest.json', views)
  writeManifest('operations.manifest.json', operations)
  console.log(`[e2e-inventory] wrote ${views.routes.length} views and ${operations.operations.length} operations`)

  return 0
}

if (process.argv[1] && process.argv[1].endsWith('generate-e2e-inventory.ts')) {
  process.exitCode = main()
}
