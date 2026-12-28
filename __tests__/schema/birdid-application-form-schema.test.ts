import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

// birdid-application-form SC16: BIRDID request type; BirdId.formUrl dropped.

const SCHEMA = readFileSync(join(process.cwd(), 'prisma', 'schema.prisma'), 'utf8')
const MIGRATIONS_DIR = join(process.cwd(), 'prisma', 'migrations')
const MIGRATION_SUFFIX = '_birdid_application_form'

const block = (kind: 'enum' | 'model', name: string): string => {
  const match = SCHEMA.match(new RegExp(`^${kind} ${name} \\{([\\s\\S]*?)^\\}`, 'm'))
  expect(match, `${kind} ${name}`).not.toBeNull()
  return match![1]
}

const migrationSql = (): string => {
  const dir = readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
    .find(d => d.isDirectory() && d.name.endsWith(MIGRATION_SUFFIX))
  expect(dir, `migration *${MIGRATION_SUFFIX}`).toBeDefined()
  return readFileSync(join(MIGRATIONS_DIR, dir!.name, 'migration.sql'), 'utf8')
}

describe('schema', () => {
  it('RequestType has BIRDID', () => {
    expect(block('enum', 'RequestType')).toMatch(/^\s*BIRDID\s*$/m)
  })

  it('BirdId has no formUrl', () => {
    expect(block('model', 'BirdId')).not.toMatch(/formUrl/)
  })
})

describe('birdid_application_form migration', () => {
  it('adds BIRDID to RequestType', () => {
    expect(migrationSql()).toMatch(/ALTER TYPE "RequestType" ADD VALUE 'BIRDID'/)
  })

  it('drops BirdId.formUrl', () => {
    expect(migrationSql()).toMatch(/ALTER TABLE "BirdId" DROP COLUMN "formUrl"/)
  })

  it('does not drop or recreate the enum, or touch Request rows', () => {
    const sql = migrationSql()
    expect(sql).not.toMatch(/DROP TYPE|CREATE TYPE/)
    expect(sql).not.toMatch(/"Request"/)
  })
})
