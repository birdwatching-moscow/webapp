import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Prisma } from '@/generated/prisma/client'

// Spec: dev/specs/robokassa-payment/spec.md — section 2 (PR 1 additive migration), feeds SC49.

const MIGRATIONS_DIR = join(process.cwd(), 'prisma', 'migrations')

const orderFields = () => (Prisma as Record<string, unknown>).OrderScalarFieldEnum as Record<string, string>

const migrationSql = () =>
  readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
    .filter(d => d.isDirectory())
    .map(d => readFileSync(join(MIGRATIONS_DIR, d.name, 'migration.sql'), 'utf8'))
    .find(s => s.includes('"paymentInvId"'))

describe('Order Robokassa columns', () => {
  it.each(['paymentInvId', 'robokassaOpKey'])('Order.%s is a field', (field) => {
    expect(orderFields()[field]).toBe(field)
  })

  it('one migration adds a non-null BIGSERIAL paymentInvId with a unique index and a nullable opKey, nothing else', () => {
    const sql = migrationSql()
    expect(sql).toBeDefined()
    expect(sql).toMatch(/ADD COLUMN\s+"paymentInvId" BIGSERIAL NOT NULL(,|;)/)
    expect(sql).toMatch(/ADD COLUMN\s+"robokassaOpKey" VARCHAR\(100\);/)
    expect(sql).toMatch(/CREATE UNIQUE INDEX "Order_paymentInvId_key" ON "Order"\("paymentInvId"\);/)
    expect(sql).not.toMatch(/\b(UPDATE|DELETE|INSERT)\b/i)
    expect(sql).not.toMatch(/DROP/i)
  })
})
