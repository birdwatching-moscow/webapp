// @vitest-environment node
// The seed runs in Node; jose (Auth.js JWT) rejects jsdom's Uint8Array from another realm.
import { describe, it, expect } from 'vitest'
import { decode } from 'next-auth/jwt'
import { seed, CHECKOUT_WALK_SLUG, SESSION_COOKIE_NAME } from '@/perf/scripts/seed'
import { recordingPrisma, type RecordedCall } from './helpers/recordingPrisma'

// performance-testing SC3 (nothing written when a guard fails), SC4 (data), SC5 (cookies)

const NOW = new Date('2026-12-14T10:00:00Z')
const SECRET = 'perf-test-secret-0123456789abcdef0123456789'
const ENV = {
  databaseUrl: 'postgresql://postgres:devpassword@localhost:5432/birdwatching_moscow',
  yooKassaMode: 'stub',
  yooKassaSecretKey: undefined,
  authSecret: SECRET,
}

const run = async (overrides: Partial<Parameters<typeof seed>[0]> = {}) => {
  const { prisma, calls } = recordingPrisma()
  const result = await seed({ prisma: prisma as never, env: ENV, buyers: 3, seats: 2, now: NOW, ...overrides })
  return { result, calls }
}

const creates = (calls: RecordedCall[], model: string) =>
  calls.filter(c => c.model === model && c.method === 'create').map(c => c.args.data as Record<string, unknown>)

describe('seed — guards write nothing (SC3)', () => {
  it.each([
    ['a remote DB', { ...ENV, databaseUrl: 'postgresql://u:p@10.0.0.5:5432/db' }, /local/i],
    ['live YooKassa mode with a live key', { ...ENV, yooKassaMode: 'live', yooKassaSecretKey: 'live_abc' }, /test/i],
    ['an unknown YooKassa mode', { ...ENV, yooKassaMode: 'sandbox' }, /YOOKASSA_MODE/],
    ['no AUTH_SECRET', { ...ENV, authSecret: '' }, /AUTH_SECRET/],
  ])('rejects %s before any DB call', async (_name, env, message) => {
    const { prisma, calls } = recordingPrisma()
    await expect(seed({ prisma: prisma as never, env, buyers: 3, seats: 2, now: NOW })).rejects.toThrow(message)
    expect(calls).toEqual([])
  })
})

describe('seed — payment modes it runs with (SC3, R2)', () => {
  it.each([
    ['stub mode (the app default)', { ...ENV, yooKassaMode: 'stub' }],
    ['no YOOKASSA_MODE at all', { ...ENV, yooKassaMode: undefined }],
    ['live mode with a test-shop key', { ...ENV, yooKassaMode: 'live', yooKassaSecretKey: 'test_abc' }],
  ])('seeds with %s', async (_name, env) => {
    const { prisma, calls } = recordingPrisma()
    await seed({ prisma: prisma as never, env, buyers: 1, seats: 1, now: NOW })
    expect(calls.some(c => c.method === 'create')).toBe(true)
  })
})

describe('seed — test data (SC4)', () => {
  it('removes earlier perf data before creating anything', async () => {
    const { calls } = await run()
    const firstCreate = calls.findIndex(c => c.method === 'create')
    expect(firstCreate).toBeGreaterThan(0)
    expect(calls.slice(0, firstCreate).every(c => c.method === 'deleteMany')).toBe(true)
  })

  it('creates N USER accounts perf-user-NNN@perf.test with sessionVersion 0', async () => {
    const { calls } = await run()
    expect(creates(calls, 'user')).toEqual([
      expect.objectContaining({ email: 'perf-user-001@perf.test', role: 'USER', sessionVersion: 0 }),
      expect.objectContaining({ email: 'perf-user-002@perf.test', role: 'USER', sessionVersion: 0 }),
      expect.objectContaining({ email: 'perf-user-003@perf.test', role: 'USER', sessionVersion: 0 }),
    ])
  })

  it('creates the ACTIVE checkout walk with capacity C, starting in the future, with one ticket type', async () => {
    const { calls } = await run()
    const walk = creates(calls, 'walk').find(w => w.slug === CHECKOUT_WALK_SLUG)
    expect(walk).toMatchObject({ status: 'ACTIVE', capacity: 2 })
    expect((walk!.startsAt as Date).getTime()).toBeGreaterThan(NOW.getTime())
    expect(walk!.ticketTypes).toEqual({ create: [expect.objectContaining({ capacity: 2 })] })
  })

  it('creates browse content: 12 perf walks and 3 perf expeditions, all ACTIVE and in the future', async () => {
    const { calls } = await run()
    const walks = creates(calls, 'walk').filter(w => w.slug !== CHECKOUT_WALK_SLUG)
    const expeditions = creates(calls, 'expedition')
    expect(walks).toHaveLength(12)
    expect(expeditions).toHaveLength(3)
    for (const item of [...walks, ...expeditions]) {
      expect(String(item.slug)).toMatch(/^perf-/)
      expect(item.status).toBe('ACTIVE')
      expect((item.startsAt as Date).getTime()).toBeGreaterThan(NOW.getTime())
    }
  })

  it('creates one guide «Perf Guide» and uses it for every walk', async () => {
    const { calls } = await run()
    expect(creates(calls, 'teamMember')).toEqual([expect.objectContaining({ name: 'Perf Guide' })])
    for (const walk of creates(calls, 'walk')) expect(walk.guideId).toBe(1)
  })

  it('returns the run metadata', async () => {
    const { result } = await run()
    expect(result).toMatchObject({ buyers: 3, seats: 2, walkSlug: CHECKOUT_WALK_SLUG, seededAt: NOW.toISOString() })
    expect(result.walkId).toEqual(expect.any(String))
    expect(result.users).toHaveLength(3)
  })
})

describe('seed — session cookies (SC5)', () => {
  it('every cookie decodes to its user with role USER and sessionVersion 0', async () => {
    const { result } = await run()
    for (const user of result.users) {
      const token = await decode({ token: user.cookie, secret: SECRET, salt: SESSION_COOKIE_NAME })
      expect(token).toMatchObject({ id: user.id, email: user.email, role: 'USER', sessionVersion: 0 })
    }
  })

  it('uses the cookie name of a local HTTP run as salt', () => {
    expect(SESSION_COOKIE_NAME).toBe('authjs.session-token')
  })
})
