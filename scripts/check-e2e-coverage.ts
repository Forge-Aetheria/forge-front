/**
 * Live E2E coverage gate (TICK-085).
 *
 * Compares the views/operations executed during a live run against the
 * generated manifests and the justified allowlists. Fails when a view or
 * operation is neither covered nor allowlisted, or when an allowlist entry no
 * longer exists in the code (stale exclusion).
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = process.cwd()
const COVERAGE_DIR = join(ROOT, 'tests', 'e2e', 'live', 'coverage')

const VIEWS_MANIFEST = join(COVERAGE_DIR, 'views.manifest.json')
const VIEWS_ALLOWLIST = join(COVERAGE_DIR, 'views.allowlist.json')
const OPS_MANIFEST = join(COVERAGE_DIR, 'operations.manifest.json')
const OPS_ALLOWLIST = join(COVERAGE_DIR, 'operations.allowlist.json')
const EXECUTED = join(COVERAGE_DIR, '.executed.json')
const REPORT = join(COVERAGE_DIR, 'report.json')

interface ViewsManifest {
  routes: Array<{ path: string; file: string }>
}
interface OperationsManifest {
  operations: Array<{ name: string; type: string; file: string }>
}
interface AllowlistEntry {
  path?: string
  name?: string
  reason: string
}
interface Allowlist {
  entries: AllowlistEntry[]
}
interface Executed {
  views: string[]
  operations: string[]
}

function readJson<T>(file: string): T {
  return JSON.parse(readFileSync(file, 'utf8')) as T
}

function loadExecuted(): Executed {
  if (!existsSync(EXECUTED)) return { views: [], operations: [] }

  try {
    return readJson<Executed>(EXECUTED)
  } catch {
    return { views: [], operations: [] }
  }
}

interface CoverageResult {
  covered: string[]
  excluded: string[]
  uncovered: string[]
  staleAllowlist: string[]
}

function evaluate(
  all: string[],
  executed: string[],
  allowlist: AllowlistEntry[],
  key: 'path' | 'name'
): CoverageResult {
  const executedSet = new Set(executed)

  const allowlistNames = allowlist
    .map(entry => entry[key])
    .filter((value): value is string => typeof value === 'string')

  const allowlistSet = new Set(allowlistNames)
  const allSet = new Set(all)

  return {
    covered: all.filter(item => executedSet.has(item)),
    excluded: all.filter(item => allowlistSet.has(item)),
    uncovered: all.filter(item => !executedSet.has(item) && !allowlistSet.has(item)),
    staleAllowlist: allowlistNames.filter(item => !allSet.has(item))
  }
}

function main(): number {
  const views = evaluate(
    readJson<ViewsManifest>(VIEWS_MANIFEST).routes.map(route => route.path),
    loadExecuted().views,
    readJson<Allowlist>(VIEWS_ALLOWLIST).entries,
    'path'
  )

  const operations = evaluate(
    readJson<OperationsManifest>(OPS_MANIFEST).operations.map(operation => operation.name),
    loadExecuted().operations,
    readJson<Allowlist>(OPS_ALLOWLIST).entries,
    'name'
  )

  const report = {
    generatedAt: new Date().toISOString(),
    views,
    operations
  }

  writeFileSync(REPORT, `${JSON.stringify(report, null, 2)}\n`, 'utf8')

  const failures: string[] = []

  if (views.uncovered.length > 0) failures.push(`uncovered views: ${views.uncovered.join(', ')}`)

  if (operations.uncovered.length > 0) {
    failures.push(`uncovered operations: ${operations.uncovered.join(', ')}`)
  }

  if (views.staleAllowlist.length > 0) {
    failures.push(`stale view allowlist entries: ${views.staleAllowlist.join(', ')}`)
  }

  if (operations.staleAllowlist.length > 0) {
    failures.push(`stale operation allowlist entries: ${operations.staleAllowlist.join(', ')}`)
  }

  console.log(
    `[e2e-coverage] views: ${views.covered.length} covered, ${views.excluded.length} excluded, ${views.uncovered.length} uncovered`
  )
  console.log(
    `[e2e-coverage] operations: ${operations.covered.length} covered, ${operations.excluded.length} excluded, ${operations.uncovered.length} uncovered`
  )

  if (failures.length > 0) {
    console.error(`[e2e-coverage] FAILED\n- ${failures.join('\n- ')}`)

    return 1
  }

  console.log('[e2e-coverage] PASSED')

  return 0
}

process.exitCode = main()
