import { describe, it, expect } from 'vitest'
import { cleanup } from '@/perf/scripts/cleanup'
import { recordingPrisma } from './helpers/recordingPrisma'

// performance-testing SC6: cleanup removes only perf-tagged data.

const LOCAL = { databaseUrl: 'postgresql://postgres:devpassword@localhost:5432/birdwatching_moscow' }
const PERF_MARKER = /perf\.test|"perf-|Perf Guide/

const run = async () => {
  const { prisma, calls } = recordingPrisma()
  await cleanup(prisma as never, LOCAL)
  return calls
}

describe('cleanup', () => {
  it('only deletes, and every delete is scoped to perf data', async () => {
    const calls = await run()
    expect(calls.length).toBeGreaterThan(0)
    for (const call of calls) {
      expect(call.method).toBe('deleteMany')
      expect(call.args.where, `${call.model}.deleteMany without where`).toBeDefined()
      expect(JSON.stringify(call.args.where), `${call.model}.deleteMany`).toMatch(PERF_MARKER)
    }
  })

  it('covers every model the seed and a checkout run create', async () => {
    const models = new Set((await run()).map(c => c.model))
    for (const model of [
      'ticket', 'orderItem', 'order', 'ticketType', 'walk',
      'request', 'expeditionDay', 'expeditionTicketType', 'expedition', 'teamMember', 'user',
    ]) {
      expect(models, model).toContain(model)
    }
  })

  it('deletes children before parents', async () => {
    const order = (await run()).map(c => c.model)
    const before = (a: string, b: string) => expect(order.indexOf(a), `${a} before ${b}`).toBeLessThan(order.indexOf(b))
    before('ticket', 'order')
    before('orderItem', 'order')
    before('order', 'user')
    before('ticketType', 'walk')
    before('walk', 'teamMember')
    before('expeditionDay', 'expedition')
    before('expedition', 'teamMember')
  })

  it('deletes users only by the perf.test domain', async () => {
    const user = (await run()).find(c => c.model === 'user')
    expect(user?.args.where).toEqual({ email: { endsWith: '@perf.test' } })
  })

  it('refuses a non-local DB and touches nothing', async () => {
    const { prisma, calls } = recordingPrisma()
    await expect(cleanup(prisma as never, { databaseUrl: 'postgresql://u:p@10.0.0.5:5432/db' })).rejects.toThrow(/local/i)
    expect(calls).toEqual([])
  })
})
