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
const VIEWS_ASSERTIONS = join(COVERAGE_DIR, 'views.assertions.json')
const OPS_MANIFEST = join(COVERAGE_DIR, 'operations.manifest.json')
const OPS_ALLOWLIST = join(COVERAGE_DIR, 'operations.allowlist.json')
const EXECUTED = join(COVERAGE_DIR, '.executed.json')
const REPORT = join(COVERAGE_DIR, 'report.json')

const LEGACY_OPERATION_REASONS = [
  'State-changing operation that needs a prepared document or precondition not seeded; deferred to deeper module flows.',
  'Read operation not reached by the covered views/fixtures (requires a document, filter or precondition not seeded).'
]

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
interface ViewAssertionEntry {
  type: 'data' | 'empty' | 'coveredBy'
  fixtureKey?: string
  expected?: string
  pattern?: string
  reason?: string
  coveredBy?: string
}
interface ViewAssertions {
  version: number
  views: Record<string, ViewAssertionEntry>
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

function assertionProblem(entry: ViewAssertionEntry | undefined): string | null {
  if (entry === undefined) return 'missing assertion entry'

  if (entry.type === 'data') {
    return entry.fixtureKey === undefined && entry.expected === undefined
      ? 'data assertion needs fixtureKey or expected'
      : null
  }

  if (entry.type === 'empty') {
    if (!entry.pattern?.trim()) return 'empty assertion needs a pattern'
    if (!entry.reason?.trim()) return 'empty assertion needs a justification reason'
    
return null
  }

  if (entry.type === 'coveredBy') {
    return entry.coveredBy?.trim() ? null : 'coveredBy assertion needs a spec reference'
  }

  
return 'unknown assertion type'
}

function main(): number {
  const viewPaths = readJson<ViewsManifest>(VIEWS_MANIFEST).routes.map(route => route.path)
  const viewAllowlist = readJson<Allowlist>(VIEWS_ALLOWLIST).entries
  const viewAssertions = readJson<ViewAssertions>(VIEWS_ASSERTIONS).views

  const allowlistedViews = new Set(
    viewAllowlist.map(entry => entry.path).filter((value): value is string => typeof value === 'string')
  )

  const views = evaluate(viewPaths, loadExecuted().views, viewAllowlist, 'path')

  const operationNames = readJson<OperationsManifest>(OPS_MANIFEST).operations.map(
    operation => operation.name
  )

  const operationAllowlist = readJson<Allowlist>(OPS_ALLOWLIST).entries
  const operations = evaluate(operationNames, loadExecuted().operations, operationAllowlist, 'name')

  const operationsCoverage = {
    executed: operations.covered.length,
    allowlisted: operations.excluded.length,
    total: operationNames.length,
    percentage:
      operationNames.length === 0
        ? 0
        : Math.round((operations.covered.length / operationNames.length) * 10000) / 100
  }

  const pendingOperations = operations.excluded

  const operationAllowlistWithoutReason = operationAllowlist
    .filter(
      entry =>
        !entry.reason?.trim() || LEGACY_OPERATION_REASONS.includes(entry.reason.trim())
    )
    .map(entry => entry.name ?? '<unknown>')

  const missingAssertions = viewPaths.filter(
    path => !allowlistedViews.has(path) && assertionProblem(viewAssertions[path]) === 'missing assertion entry'
  )

  const invalidAssertions = viewPaths
    .filter(path => !allowlistedViews.has(path))
    .map(path => ({ path, problem: assertionProblem(viewAssertions[path]) }))
    .filter((entry): entry is { path: string; problem: string } => entry.problem !== null && entry.problem !== 'missing assertion entry')

  const allowlistWithoutReason = viewAllowlist
    .filter(entry => !entry.reason?.trim())
    .map(entry => entry.path ?? '<unknown>')

  const assertionStatus = Object.fromEntries(
    viewPaths
      .filter(path => !allowlistedViews.has(path))
      .map(path => {
        const entry = viewAssertions[path]

        if (entry === undefined) return [path, 'missing'] as const
        if (entry.type === 'coveredBy') return [path, `coveredBy:${entry.coveredBy}`] as const
        
return [path, entry.type] as const
      })
  )

  const report = {
    generatedAt: new Date().toISOString(),
    views,
    assertionStatus,
    missingAssertions,
    invalidAssertions,
    allowlistWithoutReason,
    operations,
    operationsCoverage,
    pendingOperations,
    operationAllowlistWithoutReason
  }

  writeFileSync(REPORT, `${JSON.stringify(report, null, 2)}\n`, 'utf8')

  const failures: string[] = []

  if (views.uncovered.length > 0) failures.push(`uncovered views: ${views.uncovered.join(', ')}`)

  if (missingAssertions.length > 0) {
    failures.push(`views without declared assertion: ${missingAssertions.join(', ')}`)
  }

  if (invalidAssertions.length > 0) {
    failures.push(
      `invalid view assertions: ${invalidAssertions.map(entry => `${entry.path} (${entry.problem})`).join(', ')}`
    )
  }

  if (allowlistWithoutReason.length > 0) {
    failures.push(`view allowlist entries without reason: ${allowlistWithoutReason.join(', ')}`)
  }

  if (operations.uncovered.length > 0) {
    failures.push(`uncovered operations: ${operations.uncovered.join(', ')}`)
  }

  if (operationAllowlistWithoutReason.length > 0) {
    failures.push(
      `operation allowlist entries without a specific reason: ${operationAllowlistWithoutReason.join(', ')}`
    )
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
    `[e2e-coverage] assertions: ${Object.values(assertionStatus).filter(status => status === 'data').length} data, ${Object.values(assertionStatus).filter(status => status === 'empty').length} empty, ${Object.values(assertionStatus).filter(status => status.startsWith('coveredBy')).length} coveredBy, ${missingAssertions.length} missing`
  )
  console.log(
    `[e2e-coverage] operations: ${operations.covered.length} covered, ${operations.excluded.length} excluded, ${operations.uncovered.length} uncovered (${operationsCoverage.percentage}% coverage)`
  )

  if (failures.length > 0) {
    console.error(`[e2e-coverage] FAILED\n- ${failures.join('\n- ')}`)

    return 1
  }

  console.log('[e2e-coverage] PASSED')

  return 0
}

process.exitCode = main()
