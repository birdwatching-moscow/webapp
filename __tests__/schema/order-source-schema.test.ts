import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Prisma } from '@/generated/prisma/client'

const MIGRATIONS_DIR = join(process.cwd(), 'prisma', 'migrations')
const COLUMNS = [
  ['source', 40],
  ['medium', 40],
  ['campaign', 60],
  ['referrerHost', 100],
] as const

const orderFields = () => (Prisma as Record<string, unknown>).OrderScalarFieldEnum as Record<string, string>

const migrationSql = () =>
  readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
    .filter(d => d.isDirectory())
    .map(d => readFileSync(join(MIGRATIONS_DIR, d.name, 'migration.sql'), 'utf8'))
    .find(s => s.includes('"referrerHost"'))

describe('Order source columns (SC-15)', () => {
  it.each(COLUMNS)('Order.%s is a field', (field) => {
    expect(orderFields()[field]).toBe(field)
  })

  it('one migration adds the four nullable VARCHAR columns and nothing else', () => {
    const sql = migrationSql()
    expect(sql).toBeDefined()
    for (const [field, max] of COLUMNS) {
      expect(sql).toMatch(new RegExp(`ADD COLUMN\\s+"${field}" VARCHAR\\(${max}\\)(,|;)`))
    }
    expect(sql).not.toMatch(/NOT NULL/i)
    expect(sql).not.toMatch(/DEFAULT/i)
    expect(sql).not.toMatch(/CREATE (UNIQUE )?INDEX/i)
    expect(sql).not.toMatch(/\b(UPDATE|DELETE|INSERT)\b/i)
    expect(sql).not.toMatch(/DROP/i)
  })
})
