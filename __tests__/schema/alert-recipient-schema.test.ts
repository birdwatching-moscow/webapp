import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Prisma } from '@/generated/prisma/client'

const MIGRATIONS_DIR = join(process.cwd(), 'prisma', 'migrations')

describe('AlertRecipient model (SC33)', () => {
  it('is a registered model with email and createdById fields', () => {
    expect(Prisma.ModelName.AlertRecipient).toBe('AlertRecipient')
    const fields = (Prisma as Record<string, unknown>).AlertRecipientScalarFieldEnum as Record<string, string>
    expect(fields).toMatchObject({ id: 'id', email: 'email', createdAt: 'createdAt', createdById: 'createdById' })
  })

  it('a migration creates the table with a unique email and an ON DELETE SET NULL user FK', () => {
    const sql = readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
      .filter(d => d.isDirectory())
      .map(d => readFileSync(join(MIGRATIONS_DIR, d.name, 'migration.sql'), 'utf8'))
      .find(s => s.includes('CREATE TABLE "AlertRecipient"'))
    expect(sql).toBeDefined()
    expect(sql).toMatch(/CREATE UNIQUE INDEX "AlertRecipient_email_key" ON "AlertRecipient"\("email"\)/)
    expect(sql).toMatch(/FOREIGN KEY \("createdById"\) REFERENCES "User"\("id"\) ON DELETE SET NULL/)
  })
})
