import { describe, it, expect } from 'vitest'
import { computeSources } from '@/lib/admin/analytics/sources'
import { formatConversion } from '@/lib/admin/analytics/format'
import { UNKNOWN_CHANNEL_LABEL } from '@/lib/attribution/constants'

type Order = Parameters<typeof computeSources>[0][number]
type Visit = NonNullable<Parameters<typeof computeSources>[1]>[number]

const order = (over: Partial<Order>): Order => ({
  source: null, medium: null, campaign: null, referrerHost: null, totalKopecks: 100_000, ...over,
})
const visits = (over: Partial<Visit>): Visit => ({
  source: null, medium: null, campaign: null, referrerHost: null, visitors: 1, ...over,
})

const channel = (r: ReturnType<typeof computeSources>, label: string) => r.channels.find(c => c.label === label)
const campaign = (r: ReturnType<typeof computeSources>, name: string, ch: string) =>
  r.campaigns.find(c => c.campaign === name && c.channel === ch)

describe('visitors and conversion per channel and campaign (SC-11)', () => {
  const r = computeSources(
    [
      order({ source: 'telegram', campaign: 'spring' }),
      order({ source: 'tg', campaign: 'spring' }),
      order({ referrerHost: 't.me' }),
    ],
    [
      visits({ source: 'telegram', medium: 'post', campaign: 'spring', visitors: 200 }),
      visits({ referrerHost: 't.me', visitors: 100 }),
    ],
  )

  it('Telegram: 300 visitors, 3 orders, conversion 1%', () => {
    expect(channel(r, 'Telegram')).toMatchObject({ visitors: 300, orders: 3, conversion: 0.01 })
  })

  it('«spring · Telegram»: its own 200 visitors and 2 orders', () => {
    expect(campaign(r, 'spring', 'Telegram')).toMatchObject({ visitors: 200, orders: 2, conversion: 0.01 })
  })

  it('aliases merge into one row, as for orders', () => {
    expect(r.channels.filter(c => c.label === 'Telegram')).toHaveLength(1)
  })
})

describe('rows with only visitors or only orders (SC-12)', () => {
  const r = computeSources(
    [order({ source: 'vk' }), order({})],
    [visits({ source: 'podcast', campaign: 'ep-12', visitors: 40 })],
  )

  it('visitors and no orders → the row appears with 0 orders, 0 ₽, conversion 0', () => {
    expect(channel(r, 'podcast')).toMatchObject({ visitors: 40, orders: 0, kopecks: 0, conversion: 0 })
    expect(campaign(r, 'ep-12', 'podcast')).toMatchObject({ visitors: 40, orders: 0, kopecks: 0, conversion: 0 })
  })

  it('orders and no visit rows → visitors 0, conversion null', () => {
    expect(channel(r, 'ВКонтакте')).toMatchObject({ visitors: 0, conversion: null })
  })

  it('the unknown row: visitors and conversion are null', () => {
    expect(channel(r, UNKNOWN_CHANNEL_LABEL)).toMatchObject({ orders: 1, visitors: null, conversion: null })
  })

  it('no Infinity or NaN anywhere', () => {
    expect(JSON.stringify(r)).not.toMatch(/Infinity|NaN/)
    for (const c of [...r.channels, ...r.campaigns]) {
      if (c.conversion !== null) expect(Number.isFinite(c.conversion)).toBe(true)
    }
  })

  it('the overflow bucket is its own row «Прочие метки»', () => {
    const o = computeSources([], [visits({ source: '(other)', visitors: 7 })])
    expect(o.channels).toEqual([expect.objectContaining({ label: 'Прочие метки', visitors: 7, orders: 0 })])
  })
})

describe('conversion above 100% and its format (SC-13)', () => {
  it('5 orders, 2 visitors → 2.5, not capped', () => {
    const r = computeSources(
      Array.from({ length: 5 }, () => order({ source: 'vk' })),
      [visits({ source: 'vk', visitors: 2 })],
    )
    expect(channel(r, 'ВКонтакте')?.conversion).toBe(2.5)
  })

  it.each([
    [2.5, '250,0%'],
    [1 / 300, '0,3%'],
    [0.01, '1,0%'],
    [0, '0,0%'],
    [null, '—'],
  ])('%s → %s', (rate, text) => {
    expect(formatConversion(rate)).toBe(text)
  })
})

describe('sorting and the campaign cut (SC-14)', () => {
  it('revenue, then visitors, then orders, then label', () => {
    const r = computeSources(
      [order({ source: 'vk', totalKopecks: 500 })],
      [
        visits({ source: 'b', visitors: 10 }),
        visits({ source: 'a', visitors: 10 }),
        visits({ source: 'c', visitors: 50 }),
        visits({ source: 'vk', visitors: 1 }),
      ],
    )
    expect(r.channels.map(c => c.label)).toEqual(['ВКонтакте', 'c', 'a', 'b'])
  })

  it('visitors-only campaigns rank below campaigns with revenue and count in campaignsTotal', () => {
    const r = computeSources(
      Array.from({ length: 20 }, (_, i) => order({ source: 'telegram', campaign: `paid-${i}` })),
      [visits({ source: 'telegram', campaign: 'clicks-only', visitors: 9999 })],
    )
    expect(r.campaigns).toHaveLength(20)
    expect(r.campaigns.some(c => c.campaign === 'clicks-only')).toBe(false)
    expect(r.campaignsTotal).toBe(21)
  })
})
