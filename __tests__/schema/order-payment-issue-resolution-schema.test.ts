import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Prisma } from '@/generated/prisma/client'

const MIGRATIONS_DIR = join(process.cwd(), 'prisma', 'migrations')
const FIELDS = ['paymentIssueResolvedAt', 'paymentIssueResolvedById', 'paymentIssueResolution']

const orderFields = () => (Prisma as Record<string, unknown>).OrderScalarFieldEnum as Record<string, string>

const migrationSql = () =>
  readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
    .filter(d => d.isDirectory())
    .map(d => readFileSync(join(MIGRATIONS_DIR, d.name, 'migration.sql'), 'utf8'))
    .find(s => s.includes('"paymentIssueResolvedAt"'))

describe('Order payment-issue resolution (SC-18)', () => {
  it.each(FIELDS)('Order.%s is a field', (field) => {
    expect(orderFields()[field]).toBe(field)
  })

  it('one migration adds the three columns, a SET NULL foreign key and the all-or-nothing CHECK', () => {
    const sql = migrationSql()
    expect(sql).toBeDefined()
    for (const field of FIELDS) expect(sql).toMatch(new RegExp(`ADD COLUMN\\s+"${field}"`))
    expect(sql).toMatch(/"paymentIssueResolution" VARCHAR\(500\)/)
    expect(sql).toMatch(/FOREIGN KEY \("paymentIssueResolvedById"\) REFERENCES "User"\("id"\) ON DELETE SET NULL/)
    expect(sql).toMatch(/CHECK \(\("paymentIssueResolvedAt" IS NULL\) = \("paymentIssueResolution" IS NULL\)\)/)
  })
})
