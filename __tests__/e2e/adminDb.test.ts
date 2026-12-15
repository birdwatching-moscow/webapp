import { describe, it, expect } from 'vitest'
import { cleanupTag, p3Name, p3Tag } from '@/e2e/support/adminDb'
import { P3_MARKER } from '@/e2e/fixtures/seedData'

// e2e-p3 SC13: names the admin-edit tests create are marked, short, Latin-tagged, and cleanup only
// ever touches one attempt's rows.

const TEAM_NAME_MAX = 50

type Query = { sql: string; params: unknown[] }

const recordingDb = () => {
  const queries: Query[] = []
  return {
    queries,
    db: { query: async (sql: string, params: unknown[] = []) => { queries.push({ sql, params }); return { rows: [] } } },
  }
}

describe('p3Tag', () => {
  it('names the worker, the retry and a counter', () => {
    expect(p3Tag({ workerIndex: 2, retry: 1 }, 7)).toBe('w2r1n7')
  })

  it('differs between retries and between tests', () => {
    const tags = [
      p3Tag({ workerIndex: 0, retry: 0 }, 1),
      p3Tag({ workerIndex: 0, retry: 1 }, 1),
      p3Tag({ workerIndex: 0, retry: 0 }, 2),
      p3Tag({ workerIndex: 1, retry: 0 }, 1),
    ]
    expect(new Set(tags).size).toBe(tags.length)
  })
})

describe('p3Name', () => {
  it('starts with the marker, carries the tag, and fits the shortest name column', () => {
    const name = p3Name('w12r1n345', 'Team member')

    expect(name.startsWith(`${P3_MARKER} `)).toBe(true)
    expect(name.endsWith('w12r1n345')).toBe(true)
    expect(name.length).toBeLessThanOrEqual(TEAM_NAME_MAX)
  })

  it('keeps the tag Latin, so a slug made from the name is never empty', () => {
    expect(p3Name('w0r0n1', 'Прогулка')).toMatch(/ w0r0n1$/)
  })
})

describe('cleanupTag', () => {
  it("deletes only rows carrying this attempt's tag", async () => {
    const { db, queries } = recordingDb()

    await cleanupTag(db as never, 'w0r0n1')

    expect(queries.length).toBeGreaterThan(0)
    for (const { sql, params } of queries) {
      expect(sql, sql).toMatch(/^DELETE FROM/)
      expect(params, sql).toContain('%w0r0n1%')
    }
  })

  it('deletes ticket types before walks, and walks before team members', async () => {
    const { db, queries } = recordingDb()

    await cleanupTag(db as never, 'w0r0n1')

    const at = (table: string) => queries.findIndex(q => q.sql.startsWith(`DELETE FROM "${table}"`))
    expect(at('TicketType')).toBeGreaterThan(-1)
    expect(at('TicketType')).toBeLessThan(at('Walk'))
    expect(at('Walk')).toBeLessThan(at('TeamMember'))
    expect(at('Faq')).toBeGreaterThan(-1)
    expect(at('Request')).toBeGreaterThan(-1) // e2e-p3b: requests the tests insert
  })

  it('refuses an empty tag (it would match every marked row)', async () => {
    const { db } = recordingDb()
    await expect(cleanupTag(db as never, '')).rejects.toThrow()
  })
})
