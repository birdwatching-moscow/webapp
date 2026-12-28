import { describe, it, expect } from 'vitest'
import { cleanupTag, insertExpedition, p3Name, p3Tag } from '@/e2e/support/adminDb'
import { E2E_GUIDE_NAME, P3_GUIDE, P3_MARKER } from '@/e2e/fixtures/seedData'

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

// e2e-p3c SC11: expeditions created by a test go away with its tag, children first, and are built
// as the publish rules expect.
describe('cleanupTag: expeditions', () => {
  it('deletes requests, days and ticket types of tagged expeditions before the expeditions, all before team members', async () => {
    const { db, queries } = recordingDb()

    await cleanupTag(db as never, 'w0r0n1')

    const at = (prefix: string) => queries.findIndex(q => q.sql.startsWith(prefix))
    const expeditionRequests = queries.findIndex(q => q.sql.startsWith('DELETE FROM "Request"') && q.sql.includes('"expeditionId"'))
    expect(expeditionRequests).toBeGreaterThan(-1)
    expect(expeditionRequests).toBeLessThan(at('DELETE FROM "ExpeditionDay"'))
    expect(at('DELETE FROM "ExpeditionDay"')).toBeLessThan(at('DELETE FROM "Expedition" '))
    expect(at('DELETE FROM "ExpeditionTicketType"')).toBeLessThan(at('DELETE FROM "Expedition" '))
    expect(at('DELETE FROM "Expedition" ')).toBeLessThan(at('DELETE FROM "TeamMember"'))
  })

  it('cannot match the seeded [E2E] Expedition', async () => {
    const { db, queries } = recordingDb()
    await cleanupTag(db as never, 'w0r0n1')
    for (const { params } of queries) expect(params).not.toContain('%[E2E]%')
  })
})

describe('insertExpedition', () => {
  const inserted = async (options: Partial<Parameters<typeof insertExpedition>[1]> = {}) => {
    const { db, queries } = recordingDb()
    const result = await insertExpedition(db as never, {
      title: '[E2E-P3] Exp w0r0n1', status: 'ACTIVE', complete: true, ...options,
    })
    return { result, queries }
  }
  const insertsInto = (queries: Query[], table: string) => queries.filter(q => q.sql.startsWith(`INSERT INTO "${table}"`))

  it('makes an e2e-p3- slug', async () => {
    const { result } = await inserted()
    expect(result.slug).toMatch(/^e2e-p3-[0-9a-f]{8}$/)
  })

  it('links the seeded E2E Guide, never P3_GUIDE', async () => {
    const { queries } = await inserted()
    const links = insertsInto(queries, '_ExpeditionToTeamMember')
    expect(links).toHaveLength(1)
    expect(links[0].params).toContain(E2E_GUIDE_NAME)
    expect(JSON.stringify(queries)).not.toContain(P3_GUIDE.name)
  })

  it('makes one programme day per calendar day of the range when complete', async () => {
    const { queries } = await inserted({ startsAt: '2099-12-20', endsAt: '2099-12-22' })
    expect(insertsInto(queries, 'ExpeditionDay')).toHaveLength(3)
  })

  it('leaves a draft without days or ticket types when not complete', async () => {
    const { queries } = await inserted({ status: 'DRAFT', complete: false })
    expect(insertsInto(queries, 'ExpeditionDay')).toHaveLength(0)
    expect(insertsInto(queries, 'ExpeditionTicketType')).toHaveLength(0)
  })

  it('leaves an omitted publish-required field empty', async () => {
    const { queries } = await inserted({ omit: ['excludedItems'] })
    const row = insertsInto(queries, 'Expedition')[0]
    expect(row.sql).toContain('"excludedItems"')
    expect(row.params).toContainEqual([])
  })

  it('can make an expedition with no ticket types, or with no spots left', async () => {
    const noTickets = await inserted({ withTickets: false })
    expect(insertsInto(noTickets.queries, 'ExpeditionTicketType')).toHaveLength(0)
    const soldOut = await inserted({ spots: { total: 8, left: 0 } })
    expect(insertsInto(soldOut.queries, 'Expedition')[0].params).toEqual(expect.arrayContaining([8, 0]))
  })
})
