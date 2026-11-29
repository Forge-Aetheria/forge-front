import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

export const COVERAGE_DIR = join(process.cwd(), 'tests', 'e2e', 'live', 'coverage')
export const EXECUTED_FILE = join(COVERAGE_DIR, '.executed.json')

export interface ExecutedCoverage {
  operations: string[]
  views: string[]
}

export function loadExecuted(): ExecutedCoverage {
  if (!existsSync(EXECUTED_FILE)) return { operations: [], views: [] }

  try {
    return JSON.parse(readFileSync(EXECUTED_FILE, 'utf8')) as ExecutedCoverage
  } catch {
    return { operations: [], views: [] }
  }
}

function save(data: ExecutedCoverage): void {
  mkdirSync(dirname(EXECUTED_FILE), { recursive: true })
  writeFileSync(EXECUTED_FILE, `${JSON.stringify(data, null, 2)}\n`, 'utf8')
}

export function resetCoverage(): void {
  save({ operations: [], views: [] })
}

function addUnique(list: string[], value: string): string[] {
  return list.includes(value) ? list : [...list, value]
}

export function recordOperation(name: string): void {
  const data = loadExecuted()

  data.operations = addUnique(data.operations, name)
  save(data)
}

export function recordView(path: string): void {
  const data = loadExecuted()

  data.views = addUnique(data.views, path)
  save(data)
}
