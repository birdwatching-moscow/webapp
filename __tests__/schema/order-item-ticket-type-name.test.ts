import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Prisma } from '@/generated/prisma/client'

const MIGRATIONS_DIR = join(process.cwd(), 'prisma', 'migrations')

describe('OrderItem.ticketTypeName', () => {
  it('is a field on the generated OrderItem model', () => {
    const fields = (Prisma as Record<string, unknown>).OrderItemScalarFieldEnum as Record<string, string>
    expect(fields.ticketTypeName).toBe('ticketTypeName')
  })

  it('a migration adds it as a nullable VARCHAR(100) without a default', () => {
    const sql = readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
      .filter(d => d.isDirectory())
      .map(d => readFileSync(join(MIGRATIONS_DIR, d.name, 'migration.sql'), 'utf8'))
      .find(s => s.includes('"ticketTypeName"'))

    expect(sql).toBeDefined()
    expect(sql).toMatch(/ALTER TABLE "OrderItem" ADD COLUMN "ticketTypeName" VARCHAR\(100\);/)
    expect(sql).not.toMatch(/NOT NULL|DEFAULT/i)
  })
})
