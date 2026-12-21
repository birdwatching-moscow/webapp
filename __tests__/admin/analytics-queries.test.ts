import { describe, it, expect, vi, beforeEach } from 'vitest'

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    order: { findMany: vi.fn(), count: vi.fn() },
    orderItem: { findMany: vi.fn(), groupBy: vi.fn() },
    walk: { findMany: vi.fn() },
    request: { groupBy: vi.fn() },
    user: { findMany: vi.fn() },
    $queryRaw: vi.fn(),
    $queryRawUnsafe: vi.fn(),
  },
}))

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))

import { getAnalytics, TABLE_ROW_LIMIT } from '@/lib/admin/analytics/queries'
import { parseAnalyticsParams } from '@/lib/admin/analytics/range'

const NOW = new Date('2026-12-21T10:00:00Z')
const RANGE = parseAnalyticsParams({ from: '2026-12-01', to: '2026-12-31', granularity: 'month' }, NOW)
const IN_RANGE = { gte: RANGE.fromUtc, lt: RANGE.toUtcExclusive }
const msk = (local: string) => new Date(`${local}+03:00`)

type Args = { where?: Record<string, unknown>; select?: Record<string, unknown> }

/** The all-time repeat-customer query: every PAID order that has a payment date, no range. */
const isHistory = (where: Record<string, unknown> = {}) =>
  JSON.stringify(where.paidAt) === JSON.stringify({ not: null })

/** order.findMany is used three ways; answer each by its `where`. */
const orderFindMany = (data: { paid?: unknown[]; created?: unknown[]; history?: unknown[] }) =>
  (args: Args) => {
    const where = args.where ?? {}
    if ('createdAt' in where) return Promise.resolve(data.created ?? [])
    if (isHistory(where)) return Promise.resolve(data.history ?? [])
    return Promise.resolve(data.paid ?? [])
  }

const callsOf = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls.map(c => c[0] as Args)

beforeEach(() => {
  vi.clearAllMocks()
  prismaMock.order.findMany.mockImplementation(orderFindMany({}))
  prismaMock.order.count.mockResolvedValue(0)
  prismaMock.orderItem.findMany.mockResolvedValue([])
  prismaMock.orderItem.groupBy.mockResolvedValue([])
  prismaMock.walk.findMany.mockResolvedValue([])
  prismaMock.request.groupBy.mockResolvedValue([])
  prismaMock.user.findMany.mockResolvedValue([])
})

describe('getAnalytics — revenue (SC-2, SC-4)', () => {
  it('queries only PAID orders with paidAt in range', async () => {
    await getAnalytics(RANGE, NOW)
    const paidCall = callsOf(prismaMock.order.findMany).find(a => a.where && !('createdAt' in a.where) && !isHistory(a.where))
    expect(paidCall?.where).toEqual({ status: 'PAID', paidAt: IN_RANGE })
  })

  it('totals the paid orders and reports unresolved payment issues', async () => {
    prismaMock.order.findMany.mockImplementation(orderFindMany({
      paid: [
        { userId: 'u1', totalKopecks: 300_000, paidAt: msk('2026-12-05T10:00:00'), paymentIssue: null, paymentIssueResolvedAt: null },
        { userId: 'u2', totalKopecks: 150_000, paidAt: msk('2026-12-06T10:00:00'), paymentIssue: 'oversell', paymentIssueResolvedAt: null },
      ],
    }))
    const data = await getAnalytics(RANGE, NOW)
    expect(data.revenue.totalKopecks).toBe(450_000)
    expect(data.revenue.needsReview).toEqual({ count: 1, kopecks: 150_000 })
    expect(data.revenue.byBucket).toEqual([{ bucket: '2026-12-01', value: 450_000 }])
  })

  it('counts PAID orders created in range that have no paidAt', async () => {
    prismaMock.order.count.mockResolvedValue(2)
    const data = await getAnalytics(RANGE, NOW)
    expect(prismaMock.order.count).toHaveBeenCalledWith({ where: { status: 'PAID', paidAt: null, createdAt: IN_RANGE } })
    expect(data.revenue.missingPaidAt).toBe(2)
  })
})

describe('getAnalytics — per-walk revenue, ticket mix, lead time (SC-5, SC-9, SC-11, SC-16)', () => {
  const item = (walkId: string, over: Record<string, unknown> = {}) => ({
    walkId, quantity: 1, unitPriceKopecks: 100_000, ticketTypeName: 'Взрослый', hasBinoculars: false,
    order: { paidAt: msk('2026-12-01T14:00:00') },
    walk: { title: `Прогулка ${walkId}`, status: 'ACTIVE', startsAt: msk('2026-12-05T10:00:00') },
    ...over,
  })

  it('reads items of PAID orders paid in range', async () => {
    await getAnalytics(RANGE, NOW)
    expect(callsOf(prismaMock.orderItem.findMany)[0].where).toEqual({ order: { status: 'PAID', paidAt: IN_RANGE } })
  })

  it('joins walk titles and status, highest revenue first', async () => {
    prismaMock.orderItem.findMany.mockResolvedValue([
      item('a'),
      item('b', { quantity: 3, walk: { title: 'Отменённая', status: 'CANCELLED', startsAt: msk('2026-12-05T10:00:00') } }),
    ])
    const data = await getAnalytics(RANGE, NOW)
    expect(data.walkRevenue.rows[0]).toEqual({ walkId: 'b', title: 'Отменённая', status: 'CANCELLED', kopecks: 300_000, units: 3 })
    expect(data.walkRevenue.total).toBe(2)
    expect(data.leadTime.medianDays).toBe(4)
    expect(data.ticketMix.totalUnits).toBe(4)
  })

  it(`caps the per-walk table at ${50} rows and keeps the full count`, async () => {
    expect(TABLE_ROW_LIMIT).toBe(50)
    prismaMock.orderItem.findMany.mockResolvedValue(Array.from({ length: 60 }, (_, i) => item(`w${i}`)))
    const data = await getAnalytics(RANGE, NOW)
    expect(data.walkRevenue.rows).toHaveLength(50)
    expect(data.walkRevenue.total).toBe(60)
  })
})

describe('getAnalytics — fill rate (SC-7, SC-16)', () => {
  it('takes ACTIVE and PAST walks starting in range and seats from PAID orders only', async () => {
    prismaMock.walk.findMany.mockResolvedValue([
      { id: 'w1', title: 'Утро', startsAt: msk('2026-12-10T08:00:00'), capacity: 10 },
      { id: 'w2', title: 'Вечер', startsAt: msk('2026-12-12T18:00:00'), capacity: 0 },
    ])
    prismaMock.orderItem.groupBy.mockResolvedValue([{ walkId: 'w1', _sum: { quantity: 8 } }])
    const data = await getAnalytics(RANGE, NOW)

    expect(callsOf(prismaMock.walk.findMany)[0].where).toEqual({ startsAt: IN_RANGE, status: { in: ['ACTIVE', 'PAST'] } })
    expect(prismaMock.orderItem.groupBy.mock.calls[0][0]).toMatchObject({
      by: ['walkId'],
      where: { walkId: { in: ['w1', 'w2'] }, order: { status: 'PAID' } },
      _sum: { quantity: true },
    })
    expect(data.fill.rows).toEqual([
      { walkId: 'w2', title: 'Вечер', startsAt: msk('2026-12-12T18:00:00').toISOString(), capacity: 0, sold: 0, rate: null },
      { walkId: 'w1', title: 'Утро', startsAt: msk('2026-12-10T08:00:00').toISOString(), capacity: 10, sold: 8, rate: 0.8 },
    ])
  })

  it('caps the fill table at 50 rows, newest start first, and keeps the full count', async () => {
    prismaMock.walk.findMany.mockResolvedValue(Array.from({ length: 55 }, (_, i) => ({
      id: `w${i}`, title: `W${i}`, startsAt: new Date(RANGE.fromUtc.getTime() + i * 3_600_000), capacity: 10,
    })))
    const data = await getAnalytics(RANGE, NOW)
    expect(data.fill.rows).toHaveLength(50)
    expect(data.fill.total).toBe(55)
    expect(data.fill.rows[0].walkId).toBe('w54')
  })

  it('skips the seats query when no walks start in range', async () => {
    await getAnalytics(RANGE, NOW)
    expect(prismaMock.orderItem.groupBy).not.toHaveBeenCalled()
  })
})

describe('getAnalytics — abandonment (SC-8)', () => {
  it('takes orders by createdAt in range and applies lazy expiry with `now`', async () => {
    prismaMock.order.findMany.mockImplementation(orderFindMany({
      created: [
        { status: 'PAID', expiresAt: new Date('2026-12-21T09:00:00Z') },
        { status: 'PENDING', expiresAt: new Date('2026-12-21T09:00:00Z') },
        { status: 'AWAITING_PAYMENT', expiresAt: new Date('2026-12-21T10:05:00Z') },
      ],
    }))
    const data = await getAnalytics(RANGE, NOW)
    const createdCall = callsOf(prismaMock.order.findMany).find(a => a.where && 'createdAt' in a.where)
    expect(createdCall?.where).toEqual({ createdAt: IN_RANGE })
    expect(data.abandonment).toEqual({ paid: 1, notPaid: 1, inProgress: 1, rate: 0.5 })
  })
})

describe('getAnalytics — repeat customers, all time (SC-10)', () => {
  const HISTORY = [
    { userId: 'u1', paidAt: msk('2025-06-01T12:00:00') },
    { userId: 'u1', paidAt: msk('2025-06-11T12:00:00') },
    { userId: 'u1', paidAt: msk('2025-06-12T12:00:00') },
    { userId: 'u2', paidAt: msk('2025-07-15T12:00:00') },
    { userId: 'u3', paidAt: msk('2026-12-15T12:00:00') },
  ]

  it('reads every PAID order with a payment date, with no date filter', async () => {
    prismaMock.order.findMany.mockImplementation(orderFindMany({ history: HISTORY }))
    const data = await getAnalytics(RANGE, NOW)
    const historyCall = callsOf(prismaMock.order.findMany).find(a => isHistory(a.where))
    expect(historyCall).toEqual({ where: { status: 'PAID', paidAt: { not: null } }, select: { userId: true, paidAt: true } })
    // u1 is repeat (gaps 10 and 1 → median 6) although none of their orders is in the range; u2, u3 are not
    expect(data.repeat).toEqual({ buyers: 3, repeat: 1, share: 1 / 3, medianGapDays: 6 })
  })

  it('gives the same result for any selected range', async () => {
    prismaMock.order.findMany.mockImplementation(orderFindMany({ history: HISTORY }))
    const other = parseAnalyticsParams({ from: '2026-01-01', to: '2026-01-07' }, NOW)
    const [a, b] = [await getAnalytics(RANGE, NOW), await getAnalytics(other, NOW)]
    expect(b.repeat).toEqual(a.repeat)
  })
})

describe('getAnalytics — requests and sign-ups (SC-12, SC-13)', () => {
  it('counts requests by type over createdAt only (any status)', async () => {
    prismaMock.request.groupBy.mockResolvedValue([{ type: 'QUESTION', _count: { _all: 4 } }])
    const data = await getAnalytics(RANGE, NOW)
    expect(prismaMock.request.groupBy.mock.calls[0][0]).toEqual({ by: ['type'], where: { createdAt: IN_RANGE }, _count: { _all: true } })
    expect(data.requests.total).toBe(4)
    expect(data.requests.byType).toHaveLength(6)
  })

  it('counts sign-ups of non-deleted USER accounts, bucketed in Moscow time', async () => {
    prismaMock.user.findMany.mockResolvedValue([
      { createdAt: new Date('2026-12-31T21:30:00Z') },
      { createdAt: msk('2026-12-10T10:00:00') },
    ])
    const range = parseAnalyticsParams({ from: '2026-12-01', to: '2027-01-31', granularity: 'month' }, NOW)
    const data = await getAnalytics(range, NOW)
    expect(callsOf(prismaMock.user.findMany)[0]).toEqual({
      where: { role: 'USER', deletedAt: null, createdAt: { gte: range.fromUtc, lt: range.toUtcExclusive } },
      select: { createdAt: true },
    })
    expect(data.signups).toEqual({ total: 2, byBucket: [{ bucket: '2026-12-01', value: 1 }, { bucket: '2027-01-01', value: 1 }] })
  })
})

describe('getAnalytics — query hygiene (SC-15)', () => {
  const FORBIDDEN = ['email', 'name', 'message', 'phone', 'passwordHash']

  it('every findMany has a select, and none selects personal fields or message text', async () => {
    prismaMock.walk.findMany.mockResolvedValue([{ id: 'w1', title: 'T', startsAt: msk('2026-12-10T08:00:00'), capacity: 1 }])
    prismaMock.order.findMany.mockImplementation(orderFindMany({
      paid: [{ userId: 'u1', totalKopecks: 1, paidAt: msk('2026-12-11T12:00:00'), paymentIssue: null, paymentIssueResolvedAt: null }],
    }))
    await getAnalytics(RANGE, NOW)

    const findManys = [prismaMock.order.findMany, prismaMock.orderItem.findMany, prismaMock.walk.findMany, prismaMock.user.findMany]
    const serialised = findManys.flatMap(callsOf).map(a => {
      expect(a.select).toBeDefined()
      return JSON.stringify(a.select)
    }).join(' ')
    for (const field of FORBIDDEN) expect(serialised).not.toContain(`"${field}"`)
  })

  it('uses no raw SQL', async () => {
    await getAnalytics(RANGE, NOW)
    expect(prismaMock.$queryRaw).not.toHaveBeenCalled()
    expect(prismaMock.$queryRawUnsafe).not.toHaveBeenCalled()
  })
})
