import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

// e2e-p1 SC27: the smoke project also runs against staging after each deploy, where the suite has no
// database and no test users. Its specs must not reach for either.

const SMOKE_DIR = join(process.cwd(), 'e2e', 'tests', 'smoke')
const FORBIDDEN = ['support/db', 'support/authStates', 'fixtures/seedData', 'support/stubPayment']

const specs = readdirSync(SMOKE_DIR).filter(name => name.endsWith('.spec.ts'))

describe('smoke specs', () => {
  it('exist', () => {
    expect(specs.length).toBeGreaterThan(0)
  })

  it.each(specs)('%s needs no database, login or seeded data', (name) => {
    const source = readFileSync(join(SMOKE_DIR, name), 'utf8')
    for (const forbidden of FORBIDDEN) expect(source, forbidden).not.toContain(forbidden)
  })
})
