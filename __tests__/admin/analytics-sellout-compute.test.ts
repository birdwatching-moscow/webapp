import { describe, it, expect } from 'vitest'
import { computeSellOut } from '@/lib/admin/analytics/compute'
import { TABLE_ROW_LIMIT } from '@/lib/admin/analytics/constants'

const msk = (local: string) => new Date(`${local}+03:00`)
const NOW = msk('2026-12-21T13:00:00')
const START = msk('2026-12-20T09:00:00') // a past walk: both marks reached

type Walk = { id: string; title: string; startsAt: Date; capacity: number }
type Item = { walkId: string; quantity: number; paidAt: Date }

const walk = (id: string, capacity: number, startsAt: Date = START): Walk => ({ id, title: `Прогулка ${id}`, startsAt, capacity })
const item = (walkId: string, quantity: number, paidAt: Date): Item => ({ walkId, quantity, paidAt })
const totals = (items: Item[], undated: Record<string, number> = {}) => {
  const map = new Map<string, number>(Object.entries(undated))
  for (const i of items) map.set(i.walkId, (map.get(i.walkId) ?? 0) + i.quantity)
  return map
}

/** One walk, its dated items (all paid seats unless `undated` adds more). */
const single = (w: Walk, items: Item[], undated = 0, now = NOW) =>
  computeSellOut([w], totals(items, undated ? { [w.id]: undated } : {}), items, now).rows[0]

describe('computeSellOut — sold-out moment (SC-3)', () => {
  it('the item that takes cumulative seats to capacity sets the moment', () => {
    const row = single(walk('w', 10), [
      item('w', 4, msk('2026-12-01T12:00:00')),
      item('w', 5, msk('2026-12-15T12:00:00')), // day C, crosses 10
      item('w', 3, msk('2026-12-10T12:00:00')), // day B (input order must not matter)
    ])
    expect(row.soldOut).toBe(true)
    expect(row.daysBeforeStart).toBe(5)
  })

  it('9 of 10 is not sold out', () => {
    const row = single(walk('w', 10), [item('w', 9, msk('2026-12-01T12:00:00'))])
    expect(row.soldOut).toBe(false)
    expect(row.daysBeforeStart).toBeNull()
  })

  it('items with the same paidAt give the same result in either order', () => {
    const at = msk('2026-12-12T12:00:00')
    const a = single(walk('w', 5), [item('w', 2, at), item('w', 3, at)])
    const b = single(walk('w', 5), [item('w', 3, at), item('w', 2, at)])
    expect(a).toEqual(b)
    expect(a.daysBeforeStart).toBe(8)
  })
})

describe('computeSellOut — days before start in Moscow calendar days (SC-4)', () => {
  it('13 Dec 23:00 → 20 Dec 09:00 is 7 days', () => {
    expect(single(walk('w', 1), [item('w', 1, msk('2026-12-13T23:00:00'))]).daysBeforeStart).toBe(7)
  })

  it('14 Dec 00:30 → 20 Dec 09:00 is 6 days (calendar days, not 24-hour blocks)', () => {
    expect(single(walk('w', 1), [item('w', 1, msk('2026-12-14T00:30:00'))]).daysBeforeStart).toBe(6)
  })

  it('paid after the start counts as 0', () => {
    expect(single(walk('w', 1), [item('w', 1, msk('2026-12-21T10:00:00'))]).daysBeforeStart).toBe(0)
  })
})

describe('computeSellOut — shares at 7 and 1 days (SC-5)', () => {
  it('6 seats 8 days before and 3 more 2 days before → 60% and 90%', () => {
    const row = single(walk('w', 10), [
      item('w', 6, msk('2026-12-12T12:00:00')),
      item('w', 3, msk('2026-12-18T12:00:00')),
    ])
    expect(row.shareAt7).toBeCloseTo(0.6)
    expect(row.shareAt1).toBeCloseTo(0.9)
  })

  it('a seat paid on the 7th Moscow day before counts at 7, one on the 6th does not', () => {
    const row = single(walk('w', 10), [
      item('w', 1, msk('2026-12-13T23:59:00')),
      item('w', 1, msk('2026-12-14T00:01:00')),
    ])
    expect(row.shareAt7).toBeCloseTo(0.1)
    expect(row.shareAt1).toBeCloseTo(0.2)
  })

  it('a seat paid on the start day does not count at 1, the day before does', () => {
    const row = single(walk('w', 10), [
      item('w', 1, msk('2026-12-19T23:59:00')),
      item('w', 1, msk('2026-12-20T00:01:00')),
    ])
    expect(row.shareAt1).toBeCloseTo(0.1)
  })
})

describe('computeSellOut — marks not reached yet (SC-6)', () => {
  const at = (local: string) => single(walk('w', 10, msk(local)), [item('w', 2, msk('2026-12-01T12:00:00'))])

  it('a walk in 3 days: the 7-day mark has passed, the 1-day mark has not', () => {
    const row = at('2026-12-24T09:00:00')
    expect(row.shareAt7).toBeCloseTo(0.2)
    expect(row.shareAt1).toBeNull()
  })

  it('a walk in 10 days: neither mark has passed', () => {
    const row = at('2026-12-31T09:00:00')
    expect(row.shareAt7).toBeNull()
    expect(row.shareAt1).toBeNull()
  })

  it('exactly 7 Moscow days ahead → null at 7; 6 days ahead → a number', () => {
    expect(at('2026-12-28T09:00:00').shareAt7).toBeNull()
    expect(at('2026-12-27T09:00:00').shareAt7).toBeCloseTo(0.2)
  })

  it('a walk tomorrow → null at 1; today → a number', () => {
    expect(at('2026-12-22T09:00:00').shareAt1).toBeNull()
    expect(at('2026-12-21T18:00:00').shareAt1).toBeCloseTo(0.2)
  })

  it('a past walk has both marks', () => {
    const row = at('2026-12-10T09:00:00')
    expect(row.shareAt7).toBeCloseTo(0.2)
    expect(row.shareAt1).toBeCloseTo(0.2)
  })
})

describe('computeSellOut — oversell and empty walks (SC-7)', () => {
  it('12 of 10 paid early: sold out, 120% not capped, moment = the item crossing 10', () => {
    const row = single(walk('w', 10), [
      item('w', 8, msk('2026-12-01T12:00:00')),
      item('w', 2, msk('2026-12-05T12:00:00')), // reaches 10: 15 days before
      item('w', 2, msk('2026-12-09T12:00:00')),
    ])
    expect(row.soldOut).toBe(true)
    expect(row.shareAt7).toBeCloseTo(1.2)
    expect(row.daysBeforeStart).toBe(15)
  })

  it('no paid seats: not sold out, 0 once the mark has passed, null before', () => {
    const past = single(walk('w', 10), [])
    expect(past).toMatchObject({ soldOut: false, daysBeforeStart: null, shareAt7: 0, shareAt1: 0 })
    const future = single(walk('w', 10, msk('2026-12-31T09:00:00')), [])
    expect(future).toMatchObject({ shareAt7: null, shareAt1: null })
  })
})

describe('computeSellOut — capacity 0 (SC-8)', () => {
  it('not sold out, days and shares null, no NaN or Infinity', () => {
    const row = single(walk('w', 0), [item('w', 2, msk('2026-12-01T12:00:00'))])
    expect(row).toMatchObject({ soldOut: false, daysBeforeStart: null, shareAt7: null, shareAt1: null })
  })
})

describe('computeSellOut — undated paid seats (SC-9)', () => {
  it('4 dated + 6 undated of 10: sold out, moment unknown, shares from dated seats only', () => {
    const w = walk('w', 10)
    const result = computeSellOut([w], totals([item('w', 4, msk('2026-12-01T12:00:00'))], { w: 6 }), [item('w', 4, msk('2026-12-01T12:00:00'))], NOW)
    expect(result.rows[0]).toMatchObject({ soldOut: true, daysBeforeStart: null })
    expect(result.rows[0].shareAt7).toBeCloseTo(0.4)
    expect(result.soldOutCount).toBe(1)
    expect(result.medianDays).toBeNull()
  })
})

describe('computeSellOut — summary and rows (SC-10, SC-11)', () => {
  const soldOutAt = (id: string, days: number): Item => item(id, 1, new Date(START.getTime() - days * 24 * 60 * 60 * 1000))

  it('8 walks, 3 sold out with 2, 5 and 9 days → «3 of 8», median 5', () => {
    const walks = Array.from({ length: 8 }, (_, i) => walk(`w${i}`, i < 3 ? 1 : 5))
    const items = [soldOutAt('w0', 2), soldOutAt('w1', 5), soldOutAt('w2', 9), soldOutAt('w3', 3)]
    const result = computeSellOut(walks, totals(items), items, NOW)
    expect(result).toMatchObject({ total: 8, soldOutCount: 3, medianDays: 5 })
  })

  it('no sold-out walk → median null', () => {
    const result = computeSellOut([walk('w', 5)], new Map(), [], NOW)
    expect(result).toMatchObject({ total: 1, soldOutCount: 0, medianDays: null })
  })

  it('more walks than the row limit: summary counts all, rows stop at the limit', () => {
    const count = TABLE_ROW_LIMIT + 5
    const walks = Array.from({ length: count }, (_, i) => walk(`w${i}`, 1))
    const items = walks.map(w => soldOutAt(w.id, 1))
    const result = computeSellOut(walks, totals(items), items, NOW)
    expect(result.total).toBe(count)
    expect(result.soldOutCount).toBe(count)
    expect(result.rows).toHaveLength(TABLE_ROW_LIMIT)
  })

  it('rows are newest start first, with title, ISO start and capacity', () => {
    const walks = [
      walk('old', 3, msk('2026-12-02T09:00:00')),
      walk('new', 4, msk('2026-12-19T09:00:00')),
      walk('mid', 5, msk('2026-12-10T09:00:00')),
    ]
    const result = computeSellOut(walks, new Map(), [], NOW)
    expect(result.rows.map(r => r.walkId)).toEqual(['new', 'mid', 'old'])
    expect(result.rows[0]).toMatchObject({ title: 'Прогулка new', startsAt: msk('2026-12-19T09:00:00').toISOString(), capacity: 4 })
  })

  it('items of walks outside the set are ignored', () => {
    const items = [item('other', 5, msk('2026-12-01T12:00:00'))]
    const result = computeSellOut([walk('w', 5)], totals(items), items, NOW)
    expect(result.rows[0].soldOut).toBe(false)
    expect(result.rows[0].shareAt7).toBe(0)
  })
})
