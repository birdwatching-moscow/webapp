import { describe, it, expect, vi, beforeEach } from 'vitest'

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    order: { findMany: vi.fn(), count: vi.fn() },
    orderItem: { findMany: vi.fn(), groupBy: vi.fn() },
    walk: { findMany: vi.fn() },
    request: { groupBy: vi.fn() },
    user: { findMany: vi.fn() },
    sourceVisit: { groupBy: vi.fn(), aggregate: vi.fn() },
    $queryRaw: vi.fn(),
    $queryRawUnsafe: vi.fn(),
    $executeRaw: vi.fn(),
  },
}))

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))

import { getAnalytics } from '@/lib/admin/analytics/queries'
import { parseAnalyticsParams } from '@/lib/admin/analytics/range'

const msk = (local: string) => new Date(`${local}+03:00`)
const NOW = msk('2026-12-21T13:00:00')
const RANGE = parseAnalyticsParams({ from: '2026-12-01', to: '2026-12-31' }, NOW)

type Args = { where?: Record<string, unknown>; select?: Record<string, unknown> }
const callsOf = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls.map(c => c[0] as Args)
const sellOutCalls = () => callsOf(prismaMock.orderItem.findMany).filter(a => a.where && 'walkId' in a.where)

const WALKS = [
  { id: 'w1', title: 'Утки', startsAt: msk('2026-12-20T09:00:00'), capacity: 2 },
  { id: 'w2', title: 'Совы', startsAt: msk('2026-12-10T09:00:00'), capacity: 5 },
]
const DATED = [
  { walkId: 'w1', quantity: 1, order: { paidAt: msk('2026-12-01T12:00:00') } },
  { walkId: 'w1', quantity: 1, order: { paidAt: msk('2026-12-15T12:00:00') } },
  { walkId: 'w2', quantity: 2, order: { paidAt: msk('2026-12-01T12:00:00') } },
]

beforeEach(() => {
  vi.clearAllMocks()
  prismaMock.order.findMany.mockResolvedValue([])
  prismaMock.order.count.mockResolvedValue(0)
  prismaMock.orderItem.findMany.mockImplementation((a: Args) =>
    Promise.resolve(a.where && 'walkId' in a.where ? DATED : []))
  prismaMock.orderItem.groupBy.mockResolvedValue([
    { walkId: 'w1', _sum: { quantity: 2 } },
    { walkId: 'w2', _sum: { quantity: 2 } },
  ])
  prismaMock.walk.findMany.mockResolvedValue(WALKS)
  prismaMock.request.groupBy.mockResolvedValue([])
  prismaMock.user.findMany.mockResolvedValue([])
  prismaMock.sourceVisit.groupBy.mockResolvedValue([])
  prismaMock.sourceVisit.aggregate.mockResolvedValue({ _min: { day: null } })
})

describe('getAnalytics — sell-out walk set (SC-1)', () => {
  it('reuses the fill block\'s walks: one walk query, same total', async () => {
    const data = await getAnalytics(RANGE, NOW)
    expect(prismaMock.walk.findMany).toHaveBeenCalledTimes(1)
    expect(data.sellOut.total).toBe(data.fill.total)
    expect(data.sellOut.rows.map(r => r.walkId)).toEqual(['w1', 'w2'])
  })

  it('builds rows from paid totals and dated items', async () => {
    const data = await getAnalytics(RANGE, NOW)
    expect(data.sellOut.rows[0]).toMatchObject({ walkId: 'w1', title: 'Утки', soldOut: true, daysBeforeStart: 5, capacity: 2 })
    expect(data.sellOut.rows[1]).toMatchObject({ walkId: 'w2', soldOut: false, daysBeforeStart: null })
    expect(data.sellOut.rows[1].shareAt7).toBeCloseTo(0.4)
    expect(data.sellOut).toMatchObject({ soldOutCount: 1, medianDays: 5 })
  })
})

describe('getAnalytics — sell-out query (SC-2)', () => {
  it('one call for all selected walks: PAID with a payment date, minimal select', async () => {
    await getAnalytics(RANGE, NOW)
    expect(sellOutCalls()).toEqual([{
      where: { walkId: { in: ['w1', 'w2'] }, order: { status: 'PAID', paidAt: { not: null } } },
      select: { walkId: true, quantity: true, order: { select: { paidAt: true } } },
    }])
  })

  it('the number of calls does not grow with the number of walks', async () => {
    prismaMock.walk.findMany.mockResolvedValue(Array.from({ length: 55 }, (_, i) => ({
      id: `w${i}`, title: `T${i}`, startsAt: msk('2026-12-10T09:00:00'), capacity: 3,
    })))
    await getAnalytics(RANGE, NOW)
    expect(sellOutCalls()).toHaveLength(1)
  })

  it('no walks → no sell-out query, an empty result', async () => {
    prismaMock.walk.findMany.mockResolvedValue([])
    const data = await getAnalytics(RANGE, NOW)
    expect(sellOutCalls()).toHaveLength(0)
    expect(data.sellOut).toEqual({ rows: [], total: 0, soldOutCount: 0, medianDays: null })
  })

  it('no raw SQL', async () => {
    await getAnalytics(RANGE, NOW)
    expect(prismaMock.$queryRaw).not.toHaveBeenCalled()
    expect(prismaMock.$queryRawUnsafe).not.toHaveBeenCalled()
    expect(prismaMock.$executeRaw).not.toHaveBeenCalled()
  })
})
