import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

// private-request-types SC14: RequestType split without data loss.

const SCHEMA = readFileSync(join(process.cwd(), 'prisma', 'schema.prisma'), 'utf8')
const MIGRATIONS_DIR = join(process.cwd(), 'prisma', 'migrations')
const MIGRATION_SUFFIX = '_split_private_request_types'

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

describe('RequestType enum', () => {
  it('has the three private kinds and no PRIVATE_EVENT', () => {
    expect(requestTypeEnum()).toEqual([
      'EXPEDITION', 'CERTIFICATE', 'QUESTION', 'PRIVATE_WALK', 'PRIVATE_CONSULTATION', 'PRIVATE_LECTURE', 'BIRDID',
    ])
  })
})

describe('split_private_request_types migration', () => {
  it('renames PRIVATE_EVENT to PRIVATE_WALK so existing rows keep their data', () => {
    expect(migrationSql()).toMatch(/ALTER TYPE "RequestType" RENAME VALUE 'PRIVATE_EVENT' TO 'PRIVATE_WALK'/)
  })

  it.each(['PRIVATE_CONSULTATION', 'PRIVATE_LECTURE'])('adds %s', (value) => {
    expect(migrationSql()).toMatch(new RegExp(`ALTER TYPE "RequestType" ADD VALUE '${value}'`))
  })

  it('does not drop or recreate the enum', () => {
    expect(migrationSql()).not.toMatch(/DROP TYPE|CREATE TYPE/)
  })
})
