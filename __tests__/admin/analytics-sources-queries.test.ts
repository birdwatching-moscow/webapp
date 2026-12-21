import { describe, it, expect, vi, beforeEach } from 'vitest'

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    order: { findMany: vi.fn(), count: vi.fn() },
    orderItem: { findMany: vi.fn(), groupBy: vi.fn() },
    walk: { findMany: vi.fn() },
    request: { groupBy: vi.fn() },
    user: { findMany: vi.fn() },
    // visitor-conversion: mock-only addition, the read path now also groups SourceVisit rows
    sourceVisit: { groupBy: vi.fn().mockResolvedValue([]), aggregate: vi.fn().mockResolvedValue({ _min: { day: null } }) },
    $queryRaw: vi.fn(),
    $queryRawUnsafe: vi.fn(),
  },
}))

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))

import { getAnalytics } from '@/lib/admin/analytics/queries'
import { parseAnalyticsParams } from '@/lib/admin/analytics/range'

const NOW = new Date('2026-12-21T10:00:00Z')
const SOURCE_SELECT = { source: true, medium: true, campaign: true, referrerHost: true, totalKopecks: true }

type Args = { where?: Record<string, unknown>; select?: Record<string, unknown> }
const isSourcesCall = (a: Args) => Boolean(a.select && 'source' in a.select)
const sourcesCall = () => prismaMock.order.findMany.mock.calls.map(c => c[0] as Args).find(isSourcesCall)

beforeEach(() => {
  vi.clearAllMocks()
  prismaMock.order.findMany.mockImplementation((a: Args) => Promise.resolve(isSourcesCall(a)
    ? [
      { source: 'telegram', medium: null, campaign: 'dekabr', referrerHost: null, totalKopecks: 300_000 },
      { source: null, medium: null, campaign: null, referrerHost: null, totalKopecks: 100_000 },
    ]
    : []))
  prismaMock.order.count.mockResolvedValue(0)
  prismaMock.orderItem.findMany.mockResolvedValue([])
  prismaMock.orderItem.groupBy.mockResolvedValue([])
  prismaMock.walk.findMany.mockResolvedValue([])
  prismaMock.request.groupBy.mockResolvedValue([])
  prismaMock.user.findMany.mockResolvedValue([])
})

describe('getAnalytics — sources (SC-18)', () => {
  it('reads PAID orders paid in the range, selecting only the four source fields and the total', async () => {
    const range = parseAnalyticsParams({ from: '2026-12-01', to: '2026-12-31' }, NOW)
    const data = await getAnalytics(range, NOW)
    expect(sourcesCall()).toEqual({
      where: { status: 'PAID', paidAt: { gte: range.fromUtc, lt: range.toUtcExclusive } },
      select: SOURCE_SELECT,
    })
    expect(data.sources.channels.map(c => [c.label, c.kopecks])).toEqual([
      ['Telegram', 300_000],
      ['Прямой заход / неизвестно', 100_000],
    ])
    expect(data.sources.unknownOrders).toBe(1)
  })

  it('follows «Всё время»', async () => {
    const range = parseAnalyticsParams({ period: 'all' }, NOW)
    await getAnalytics(range, NOW)
    expect(sourcesCall()?.where).toEqual({ status: 'PAID', paidAt: { gte: new Date(0), lt: range.toUtcExclusive } })
  })

  it('uses no raw SQL', async () => {
    await getAnalytics(parseAnalyticsParams({}, NOW), NOW)
    expect(prismaMock.$queryRaw).not.toHaveBeenCalled()
    expect(prismaMock.$queryRawUnsafe).not.toHaveBeenCalled()
  })
})
