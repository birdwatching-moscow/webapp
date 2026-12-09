import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Prisma } from '@/generated/prisma/client'

const MIGRATIONS_DIR = join(process.cwd(), 'prisma', 'migrations')
const DROPPED = ['purchaseEmailSubject', 'purchaseEmailBody', 'emailSubject', 'emailBody']

const fieldsOf = (model: string) =>
  (Prisma as Record<string, unknown>)[`${model}ScalarFieldEnum`] as Record<string, string>

const migrationSql = () =>
  readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
    .filter(d => d.isDirectory())
    .map(d => readFileSync(join(MIGRATIONS_DIR, d.name, 'migration.sql'), 'utf8'))
    .find(s => s.includes('"reminderSentAt"'))

describe('Walk email columns are dropped (SC6)', () => {
  it.each(DROPPED)('Walk.%s is not a field', (field) => {
    expect(fieldsOf('Walk')[field]).toBeUndefined()
  })

  it('Walk.reminderDaysBefore is kept', () => {
    expect(fieldsOf('Walk').reminderDaysBefore).toBe('reminderDaysBefore')
  })
})

describe('OrderItem.reminderSentAt (SC6)', () => {
  it('is a field on OrderItem', () => {
    expect(fieldsOf('OrderItem').reminderSentAt).toBe('reminderSentAt')
  })

  it('one migration adds it as nullable timestamptz and drops exactly the four Walk columns', () => {
    const sql = migrationSql()
    expect(sql).toBeDefined()
    expect(sql).toMatch(/ALTER TABLE "OrderItem" ADD COLUMN\s+"reminderSentAt" TIMESTAMPTZ(\(\d\))?;/)
    for (const col of DROPPED) expect(sql).toMatch(new RegExp(`DROP COLUMN\\s+"${col}"`))
    expect(sql!.match(/DROP COLUMN/g)).toHaveLength(DROPPED.length)
  })
})
