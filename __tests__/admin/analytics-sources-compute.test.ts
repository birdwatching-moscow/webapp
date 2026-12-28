import { describe, it, expect } from 'vitest'
import { computeSources, CAMPAIGN_ROW_LIMIT } from '@/lib/admin/analytics/sources'
import { UNKNOWN_CHANNEL_LABEL } from '@/lib/attribution/constants'

type Row = Parameters<typeof computeSources>[0][number]

const order = (over: Partial<Row>): Row => ({
  source: null, medium: null, campaign: null, referrerHost: null, totalKopecks: 0, ...over,
})

describe('computeSources — channels (SC-17)', () => {
  const ORDERS = [
    order({ source: 'telegram', totalKopecks: 100_000 }),
    order({ source: 'tg', totalKopecks: 200_000 }),
    order({ referrerHost: 't.me', totalKopecks: 300_000 }),
    order({ referrerHost: 'vk.com', totalKopecks: 400_000 }),
    order({ totalKopecks: 50_000 }),
    order({ totalKopecks: 50_000 }),
  ]

  it('groups by channel, sorted by revenue, with shares of revenue', () => {
    const r = computeSources(ORDERS)
    expect(r.channels.map(c => [c.label, c.orders, c.kopecks])).toEqual([
      ['Telegram', 3, 600_000],
      ['ВКонтакте', 1, 400_000],
      [UNKNOWN_CHANNEL_LABEL, 2, 100_000],
    ])
    expect(r.channels.map(c => Math.round((c.share ?? 0) * 100))).toEqual([55, 36, 9])
    expect(r.totalKopecks).toBe(1_100_000)
    expect(r.unknownOrders).toBe(2)
  })

  it('ties: by orders, then by label', () => {
    const r = computeSources([
      order({ source: 'b', totalKopecks: 100 }),
      order({ source: 'a', totalKopecks: 100 }),
      order({ source: 'c', totalKopecks: 50 }),
      order({ source: 'c', totalKopecks: 50 }),
    ])
    expect(r.channels.map(c => c.label)).toEqual(['c', 'a', 'b'])
  })

  it('zero total revenue → share null (shown as «—»)', () => {
    const r = computeSources([order({ source: 'vk' })])
    expect(r.channels[0].share).toBeNull()
  })

  it('no orders → empty', () => {
    expect(computeSources([])).toEqual({
      channels: [], campaigns: [], campaignsTotal: 0, totalKopecks: 0, unknownOrders: 0, orders: 0,
    })
  })
})

describe('computeSources — campaigns (SC-19)', () => {
  it(`top ${20} by revenue; orders without campaign are left out`, () => {
    expect(CAMPAIGN_ROW_LIMIT).toBe(20)
    const rows = Array.from({ length: 25 }, (_, i) => order({ source: 'telegram', campaign: `c${i}`, totalKopecks: 1000 + i }))
    const r = computeSources([...rows, order({ source: 'vk', totalKopecks: 999_999 })])
    expect(r.campaigns).toHaveLength(20)
    expect(r.campaignsTotal).toBe(25)
    // Changed with human OK (visitor-conversion): rows now carry visitors and conversion.
    expect(r.campaigns[0]).toEqual({ campaign: 'c24', channel: 'Telegram', orders: 1, kopecks: 1024, visitors: 0, conversion: null })
    expect(r.campaigns.some(c => c.channel === 'ВКонтакте')).toBe(false)
  })

  it('the same campaign from two channels is two rows', () => {
    const r = computeSources([
      order({ source: 'telegram', campaign: 'dekabr', totalKopecks: 100 }),
      order({ source: 'vk', campaign: 'dekabr', totalKopecks: 200 }),
    ])
    expect(r.campaigns.map(c => [c.campaign, c.channel])).toEqual([['dekabr', 'ВКонтакте'], ['dekabr', 'Telegram']])
  })
})
