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
  },
}))

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))

import { getAnalytics } from '@/lib/admin/analytics/queries'
import { parseAnalyticsParams } from '@/lib/admin/analytics/range'

const NOW = new Date('2026-12-21T10:00:00Z')
const BY = ['source', 'medium', 'campaign', 'referrerHost']

type Args = { select?: Record<string, unknown> }
const isSourcesCall = (a: Args) => Boolean(a.select && 'source' in a.select)

beforeEach(() => {
  vi.clearAllMocks()
  prismaMock.order.findMany.mockImplementation((a: Args) => Promise.resolve(isSourcesCall(a)
    ? [{ source: 'telegram', medium: null, campaign: 'dekabr', referrerHost: null, totalKopecks: 300_000 }]
    : []))
  prismaMock.order.count.mockResolvedValue(0)
  prismaMock.orderItem.findMany.mockResolvedValue([])
  prismaMock.orderItem.groupBy.mockResolvedValue([])
  prismaMock.walk.findMany.mockResolvedValue([])
  prismaMock.request.groupBy.mockResolvedValue([])
  prismaMock.user.findMany.mockResolvedValue([])
  prismaMock.sourceVisit.groupBy.mockResolvedValue([
    { source: 'telegram', medium: '', campaign: 'dekabr', referrerHost: '', _sum: { count: 200 } },
    { source: '', medium: '', campaign: '', referrerHost: 't.me', _sum: { count: 100 } },
  ])
  prismaMock.sourceVisit.aggregate.mockResolvedValue({ _min: { day: new Date('2026-12-05T00:00:00Z') } })
})

describe('getAnalytics — visitors (SC-10)', () => {
  it('groups visits by the four key fields within the range\'s Moscow days', async () => {
    const range = parseAnalyticsParams({ from: '2026-12-01', to: '2026-12-31' }, NOW)
    await getAnalytics(range, NOW)
    expect(prismaMock.sourceVisit.groupBy).toHaveBeenCalledWith({
      by: BY,
      where: { day: { gte: new Date('2026-12-01T00:00:00Z'), lte: new Date('2026-12-31T00:00:00Z') } },
      _sum: { count: true },
    })
  })

  it('«Всё время» adds no day bound', async () => {
    await getAnalytics(parseAnalyticsParams({ period: 'all' }, NOW), NOW)
    const args = prismaMock.sourceVisit.groupBy.mock.calls[0][0] as { where?: { day?: unknown } }
    expect(args.where?.day).toBeUndefined()
  })

  it('merges visitors into the channel and campaign rows ("" read back as null)', async () => {
    const data = await getAnalytics(parseAnalyticsParams({}, NOW), NOW)
    expect(data.sources.channels).toEqual([
      expect.objectContaining({ label: 'Telegram', orders: 1, visitors: 300 }),
    ])
    expect(data.sources.campaigns).toEqual([
      expect.objectContaining({ campaign: 'dekabr', channel: 'Telegram', orders: 1, visitors: 200, conversion: 1 / 200 }),
    ])
  })

  it('counting start = the earliest day with data, as a Moscow date', async () => {
    await getAnalytics(parseAnalyticsParams({}, NOW), NOW).then(d => expect(d.sources.countingStartedOn).toBe('2026-12-05'))
    expect(prismaMock.sourceVisit.aggregate).toHaveBeenCalledWith({ _min: { day: true } })
  })

  it('no visits ever → countingStartedOn null', async () => {
    prismaMock.sourceVisit.aggregate.mockResolvedValue({ _min: { day: null } })
    const data = await getAnalytics(parseAnalyticsParams({}, NOW), NOW)
    expect(data.sources.countingStartedOn).toBeNull()
  })

  it('still no raw SQL on the read path', async () => {
    await getAnalytics(parseAnalyticsParams({}, NOW), NOW)
    expect(prismaMock.$queryRaw).not.toHaveBeenCalled()
    expect(prismaMock.$queryRawUnsafe).not.toHaveBeenCalled()
  })
})
