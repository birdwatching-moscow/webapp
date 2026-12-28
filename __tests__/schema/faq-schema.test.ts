import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Prisma } from '@/generated/prisma/client'
import { FAQ_SEED } from '../fixtures/faqSeed'

// admin-faq SC36: Faq model and the migration that seeds the 12 original items.

const MIGRATIONS_DIR = join(process.cwd(), 'prisma', 'migrations')

const faqMigration = () =>
  readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
    .filter(d => d.isDirectory())
    .map(d => readFileSync(join(MIGRATIONS_DIR, d.name, 'migration.sql'), 'utf8'))
    .find(s => s.includes('CREATE TABLE "Faq"'))

// ('question', 'answer', order, published) — SQL strings escape ' as ''.
const TUPLE = /\(\s*'((?:[^']|'')*)'\s*,\s*'((?:[^']|'')*)'\s*,\s*(\d+)\s*,\s*(true|false)\s*\)/g
const unescape = (s: string) => s.replace(/''/g, "'")

describe('Faq model (SC36)', () => {
  it('is registered with id, question, answer, order, published', () => {
    expect(Prisma.ModelName.Faq).toBe('Faq')
    const fields = (Prisma as Record<string, unknown>).FaqScalarFieldEnum as Record<string, string>
    expect(fields).toEqual({ id: 'id', question: 'question', answer: 'answer', order: 'order', published: 'published' })
  })
})

describe('Faq migration (SC36)', () => {
  it('creates the table', () => {
    expect(faqMigration()).toBeDefined()
  })

  it('inserts the 12 original items verbatim, in order 1..12, all published', () => {
    const sql = faqMigration() ?? ''
    const insert = sql.slice(sql.indexOf('INSERT INTO "Faq"'))
    expect(insert).toMatch(/^INSERT INTO "Faq"\s*\(\s*"question"\s*,\s*"answer"\s*,\s*"order"\s*,\s*"published"\s*\)/)
    const rows = [...insert.matchAll(TUPLE)].map(m => ({
      q: unescape(m[1]), a: unescape(m[2]), order: Number(m[3]), published: m[4],
    }))
    expect(rows.map(r => ({ q: r.q, a: r.a }))).toEqual(FAQ_SEED)
    expect(rows.map(r => r.order)).toEqual(FAQ_SEED.map((_, i) => i + 1))
    expect(rows.every(r => r.published === 'true')).toBe(true)
  })

  it('lets the id sequence assign ids (no explicit id column in the insert)', () => {
    const sql = faqMigration() ?? ''
    expect(sql).not.toMatch(/INSERT INTO "Faq"\s*\(\s*"id"/)
  })
})
