import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

// admin-list-loading C20: indexes for the admin list queries.

const SCHEMA = readFileSync(join(process.cwd(), 'prisma', 'schema.prisma'), 'utf8')
const MIGRATIONS_DIR = join(process.cwd(), 'prisma', 'migrations')

const INDEXES: [model: string, columns: string[]][] = [
  ['Ticket',  ['walkId']],            // walks list: _count.tickets per walk
  ['Request', ['createdAt']],         // requests list: ORDER BY createdAt DESC
  ['User',    ['createdAt']],         // users list: ORDER BY createdAt DESC
  ['Order',   ['userId', 'createdAt']], // purchase history: WHERE userId ORDER BY createdAt DESC
]

const modelBlock = (model: string): string => {
  const match = SCHEMA.match(new RegExp(`^model ${model} \\{([\\s\\S]*?)^\\}`, 'm'))
  expect(match, `model ${model}`).not.toBeNull()
  return match![1]
}

const indexName = (model: string, columns: string[]) => `${model}_${columns.join('_')}_idx`

const migrationSql = () =>
  readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
    .filter(d => d.isDirectory())
    .map(d => readFileSync(join(MIGRATIONS_DIR, d.name, 'migration.sql'), 'utf8'))
    .find(sql => sql.includes(`"${indexName('Request', ['createdAt'])}"`))

describe('admin list indexes — schema (C20)', () => {
  it.each(INDEXES)('%s has @@index(%j)', (model, columns) => {
    expect(modelBlock(model)).toMatch(new RegExp(`@@index\\(\\[${columns.join(',\\s*')}\\]\\)`))
  })

  it('keeps the existing Request status index', () => {
    expect(modelBlock('Request')).toMatch(/@@index\(\[status\]\)/)
  })
})

describe('admin list indexes — migration (C20)', () => {
  it('one migration creates all four indexes', () => {
    const sql = migrationSql()
    expect(sql).toBeDefined()
    for (const [model, columns] of INDEXES) {
      const cols = columns.map(c => `"${c}"`).join(',\\s*')
      expect(sql).toMatch(new RegExp(`CREATE INDEX "${indexName(model, columns)}" ON "${model}"\\(${cols}\\);`))
    }
  })

  it('does nothing else: exactly four statements, no DROP or ALTER', () => {
    const sql = migrationSql() ?? ''
    const statements = sql
      .split('\n')
      .filter(line => !line.trim().startsWith('--'))
      .join('\n')
      .split(';')
      .map(s => s.trim())
      .filter(Boolean)
    expect(statements).toHaveLength(INDEXES.length)
    for (const statement of statements) expect(statement).toMatch(/^CREATE INDEX /)
    expect(sql).not.toMatch(/\bDROP\b|\bALTER\b/)
  })
})
