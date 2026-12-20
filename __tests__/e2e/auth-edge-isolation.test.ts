import { describe, it, expect } from 'vitest'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

// e2e-p4-login SC11: auth-edge changes seeded accounts (hash, blockedAt, sessionVersion, tokens), so
// each P4 row belongs to exactly one spec file, and no spec touches a row another project reads.

const DIR = join(process.cwd(), 'e2e', 'tests', 'auth-edge')
const P4_ROWS = ['P4_BLOCK_USER', 'P4_BLOCK_ADMIN_CODE', 'P4_BLOCK_ADMIN_PW', 'P4_RESET_ADMIN', 'P4_RESET_ADMIN_LOGIN', 'P4_FIRST_ADMIN']
/** Read by auth, api, purchase, admin and admin-edit. E2E_USER may be read (SC7), never changed: see below. */
const SHARED_ROWS = ['E2E_USER2', 'E2E_LOGIN_USER', 'E2E_ADMIN', 'E2E_ADMIN_RESET', 'E2E_SUPERADMIN']
const READ_ONLY_ROWS = ['E2E_USER']

const specs = existsSync(DIR) ? readdirSync(DIR).filter(name => name.endsWith('.spec.ts')) : []
const sourceOf = (name: string) => readFileSync(join(DIR, name), 'utf8')

/** Names imported from the seed data module. */
const seedImports = (source: string): string[] => {
  const match = /import\s*\{([^}]*)\}\s*from\s*'[^']*fixtures\/seedData'/.exec(source)
  return match ? match[1].split(',').map(s => s.trim()).filter(Boolean) : []
}

describe('auth-edge specs', () => {
  it('are the six spec files', () => {
    expect([...specs].sort()).toEqual([
      'admin-password-step.spec.ts',
      'blocked-login.spec.ts',
      'code-failures.spec.ts',
      'code-resend.spec.ts',
      'password-reset.spec.ts',
      'registration-complete.spec.ts',
    ])
  })

  it.each(P4_ROWS)('%s is imported by exactly one spec', (row) => {
    const owners = specs.filter(name => seedImports(sourceOf(name)).includes(row))
    expect(owners, row).toHaveLength(1)
  })

  it.each(specs)('%s uses no seeded row another project reads, and no P3 row', (name) => {
    const imported = seedImports(sourceOf(name))
    for (const row of SHARED_ROWS) expect(imported, row).not.toContain(row)
    expect(imported.filter(n => n.startsWith('P3_'))).toEqual([])
  })

  it.each(specs)('%s only reads E2E_USER, never passes it to a helper that writes', (name) => {
    const source = sourceOf(name)
    if (!READ_ONLY_ROWS.some(row => seedImports(source).includes(row))) return
    expect(source).not.toMatch(/(restoreAccount|blockAccount|plantResetToken|deleteAccountByEmail|plantLoginCode|plantExpiredLoginCode)\([^)]*E2E_USER\b/)
  })
})
