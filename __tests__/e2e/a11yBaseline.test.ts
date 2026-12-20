import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { A11Y_BASELINE } from '@/e2e/support/a11yBaseline'
import { A11Y_SCANS } from '@/e2e/support/a11yScans'

// e2e-p4-a11y SC2: the baseline data satisfies the structural rules; the fixme guard is at 0.

/** How many test.fixme() calls are allowed in the a11y spec directory. Raise only with approval. */
// Approved baseline size (red-phase triage, 2026-12-20). Raising it needs the owner's approval in a PR.
const A11Y_BASELINE_CEILING = 20
const A11Y_FIXME_CEILING = 0

const A11Y_DIR = join(process.cwd(), 'e2e', 'tests', 'a11y')
const scanKeys = new Set(A11Y_SCANS.map(s => s.key))

const a11ySpecs = (() => {
  try {
    return readdirSync(A11Y_DIR).filter(f => f.endsWith('.spec.ts'))
  } catch {
    return []
  }
})()

describe('A11Y_BASELINE entries', () => {
  it('every entry has a non-empty reason and tracking', () => {
    for (const e of A11Y_BASELINE) {
      expect(e.reason.trim(), `rule=${e.rule} target=${e.target} reason`).not.toBe('')
      expect(e.tracking.trim(), `rule=${e.rule} target=${e.target} tracking`).not.toBe('')
    }
  })

  it('every scan key exists in A11Y_SCANS', () => {
    for (const e of A11Y_BASELINE) {
      expect(scanKeys, `unknown scan key: ${e.scan}`).toContain(e.scan)
    }
  })

  it('every rule matches ^[a-z0-9-]+$', () => {
    for (const e of A11Y_BASELINE) {
      expect(e.rule, `rule: ${e.rule}`).toMatch(/^[a-z0-9-]+$/)
    }
  })

  it('every target is non-empty and contains no wildcard *', () => {
    for (const e of A11Y_BASELINE) {
      expect(e.target.trim(), `target empty for rule=${e.rule}`).not.toBe('')
      expect(e.target, `target contains * for rule=${e.rule}`).not.toContain('*')
    }
  })

  it('no duplicate (scan, rule, target) triple', () => {
    const seen = new Set<string>()
    for (const e of A11Y_BASELINE) {
      const key = `${e.scan}|||${e.rule}|||${e.target}`
      expect(seen, `duplicate: ${key}`).not.toContain(key)
      seen.add(key)
    }
  })

  it('length is at most A11Y_BASELINE_CEILING', () => {
    expect(A11Y_BASELINE.length).toBeLessThanOrEqual(A11Y_BASELINE_CEILING)
  })
})

describe('test.fixme guard', () => {
  it('a11y spec files exist', () => {
    expect(a11ySpecs.length).toBeGreaterThan(0)
  })

  it('count of test.fixme calls does not exceed the ceiling', () => {
    let count = 0
    for (const name of a11ySpecs) {
      const src = readFileSync(join(A11Y_DIR, name), 'utf8')
      const matches = src.match(/test\.fixme\(/g)
      count += matches?.length ?? 0
    }
    expect(count, `${count} test.fixme calls found, ceiling is ${A11Y_FIXME_CEILING}`).toBeLessThanOrEqual(A11Y_FIXME_CEILING)
  })

  it('every test.fixme has a non-empty reason string', () => {
    for (const name of a11ySpecs) {
      const src = readFileSync(join(A11Y_DIR, name), 'utf8')
      // Match test.fixme('reason') and test.fixme(condition, 'reason')
      const bare = [...src.matchAll(/test\.fixme\(\s*(?!['"])/g)]
      // Any fixme that is test.fixme() with no string argument and no condition is flagged
      const noReason = [...src.matchAll(/test\.fixme\(\s*\)/g)]
      expect(noReason, `${name}: test.fixme() with no reason`).toHaveLength(0)
    }
  })
})
