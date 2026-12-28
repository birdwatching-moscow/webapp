import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Prisma } from '@/generated/prisma/client'

const MIGRATIONS_DIR = join(process.cwd(), 'prisma', 'migrations')
const TEXT_COLUMNS = [['source', 40], ['medium', 40], ['campaign', 60], ['referrerHost', 100]] as const

const fields = () => (Prisma as Record<string, unknown>).SourceVisitScalarFieldEnum as Record<string, string> | undefined

const migrationSql = () =>
  readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
    .filter(d => d.isDirectory())
    .map(d => readFileSync(join(MIGRATIONS_DIR, d.name, 'migration.sql'), 'utf8').replace(/\r\n/g, '\n'))
    .find(s => s.includes('CREATE TABLE "SourceVisit"'))

describe('SourceVisit (SC-9)', () => {
  it('the model has the day, the four key columns and the count', () => {
    expect(Object.keys(fields() ?? {}).sort()).toEqual(['campaign', 'count', 'day', 'id', 'medium', 'referrerHost', 'source'])
  })

  it('the migration creates only that table and its unique index', () => {
    const sql = migrationSql()
    expect(sql).toBeDefined()
    expect(sql).toMatch(/"day" DATE NOT NULL/)
    expect(sql).toMatch(/"count" INTEGER NOT NULL DEFAULT 0/)
    for (const [col, max] of TEXT_COLUMNS) {
      expect(sql).toMatch(new RegExp(`"${col}" VARCHAR\\(${max}\\) NOT NULL DEFAULT ''`))
    }
    expect(sql).toMatch(/CREATE UNIQUE INDEX "[^"]+" ON "SourceVisit"\("day", "source", "medium", "campaign", "referrerHost"\)/)
    expect(sql).not.toMatch(/ALTER TABLE|DROP|\bUPDATE\b|\bDELETE\b|\bINSERT\b/i)
    expect(sql!.match(/CREATE TABLE/g)).toHaveLength(1)
  })
})
