import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

// e2e-p3 SC13: admin-edit writes data, so it must never use the seeded rows other projects read.
// It works on its own P3_* rows and on rows it creates.

const DIR = join(process.cwd(), 'e2e', 'tests', 'admin-edit')
const SHARED_ROWS = ['BUY_WALK', 'SOLD_OUT_WALK', 'HOLD_WALK', 'E2E_EXPEDITION', 'E2E_USER', 'E2E_USER2', 'BUYER_ORDER', 'FOREIGN_ORDER']

const specs = readdirSync(DIR).filter(name => name.endsWith('.spec.ts'))

/** Names imported from the seed data module. */
const seedImports = (source: string): string[] => {
  const match = /import\s*\{([^}]*)\}\s*from\s*'[^']*fixtures\/seedData'/.exec(source)
  return match ? match[1].split(',').map(s => s.trim()).filter(Boolean) : []
}

describe('admin-edit specs', () => {
  it('exist', () => {
    expect(specs.length).toBeGreaterThan(0)
  })

  it.each(specs)('%s uses no seeded row another project reads', (name) => {
    const imported = seedImports(readFileSync(join(DIR, name), 'utf8'))
    for (const row of SHARED_ROWS) expect(imported, row).not.toContain(row)
  })
})
