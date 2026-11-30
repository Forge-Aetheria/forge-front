import assert from 'node:assert/strict'
import { readFileSync , readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'


const ROOT = join(process.cwd(), 'src')
const ALLOWED = ['dateFormatter.ts', 'dateFormatter.test.ts', 'dateFormatter.regression.test.ts']

function files(dir: string): string[] {
  const out: string[] = []

  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)

    if (entry === 'node_modules' || entry.startsWith('.')) continue

    const stat = statSync(full)

    if (stat.isDirectory()) out.push(...files(full))
    else if (/\.(ts|tsx)$/.test(entry)) out.push(full)
  }

  return out
}

describe('date formatting regression guard', () => {
  it('no ad-hoc date formatting outside the shared utility', () => {
    const violations: Array<{ file: string; line: string }> = []

    for (const file of files(ROOT)) {
      if (ALLOWED.some((allowed) => file.endsWith(allowed))) continue

      const content = readFileSync(file, 'utf8')

      content.split('\n').forEach((line) => {
        if (/toLocaleDateString|toLocaleTimeString/.test(line)) {
          violations.push({ file, line: line.trim() })
        }

        if (/new\s+Date\(.*\)\.toLocaleString/.test(line)) {
          violations.push({ file, line: line.trim() })
        }

        if (/toLocaleString\([^)]*(dateStyle|timeStyle)/.test(line)) {
          violations.push({ file, line: line.trim() })
        }
      })
    }

    assert.deepEqual(
      violations,
      [],
      `Ad-hoc date formatting found:\n${violations.map((violation) => `${violation.file}: ${violation.line}`).join('\n')}`
    )
  })
})
