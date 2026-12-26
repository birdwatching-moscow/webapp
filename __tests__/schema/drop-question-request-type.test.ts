import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { RequestType } from '@/lib/enums'
import { STANDALONE_TYPES, TYPE_LABELS } from '@/app/admin/requests/_constants'

// request-form-texts: the «Задать вопрос» request type is removed, with its data.

const SCHEMA = readFileSync(join(process.cwd(), 'prisma', 'schema.prisma'), 'utf8')
const MIGRATIONS_DIR = join(process.cwd(), 'prisma', 'migrations')
const MIGRATION_SUFFIX = '_drop_question_request_type'

const requestTypeEnum = (): string[] => {
  const match = SCHEMA.match(/^enum RequestType \{([\s\S]*?)^\}/m)
  expect(match, 'enum RequestType').not.toBeNull()
  return match![1].split('\n').map(l => l.trim()).filter(Boolean)
}

const migrationSql = (): string => {
  const dir = readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
    .find(d => d.isDirectory() && d.name.endsWith(MIGRATION_SUFFIX))
  expect(dir, `migration *${MIGRATION_SUFFIX}`).toBeDefined()
  return readFileSync(join(MIGRATIONS_DIR, dir!.name, 'migration.sql'), 'utf8')
}

describe('QUESTION is removed from the code', () => {
  it('the Prisma enum has no QUESTION', () => {
    expect(requestTypeEnum()).not.toContain('QUESTION')
  })

  it('the app enum has no QUESTION', () => {
    expect(Object.values(RequestType)).not.toContain('QUESTION')
  })

  it('/admin lists no «Вопрос» type', () => {
    expect(STANDALONE_TYPES).toEqual(['EXPEDITION', 'BIRDID', 'CERTIFICATE'])
    expect(Object.keys(TYPE_LABELS)).not.toContain('QUESTION')
  })
})

describe('drop_question_request_type migration', () => {
  it('deletes QUESTION requests before the type is replaced', () => {
    const sql = migrationSql()
    const del = sql.search(/DELETE FROM "Request" WHERE "type" = 'QUESTION'/)
    const create = sql.search(/CREATE TYPE "RequestType"/)
    expect(del).toBeGreaterThanOrEqual(0)
    expect(create).toBeGreaterThan(del)
  })

  it('recreates RequestType without QUESTION', () => {
    const created = migrationSql().match(/CREATE TYPE "RequestType" AS ENUM \(([^)]*)\)/)
    expect(created).not.toBeNull()
    expect(created![1]).not.toContain('QUESTION')
    expect(created![1]).toContain('BIRDID')
  })
})
