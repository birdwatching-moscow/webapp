import { describe, it, expect } from 'vitest'
import {
  moscowBucketStart,
  sumByBucket,
  median,
  computeRevenue,
  revenueByWalk,
  computeAbandonment,
  fillRate,
  computeTicketMix,
  computeRepeat,
  computeLeadTime,
  countRequestsByType,
} from '@/lib/admin/analytics/compute'

const msk = (local: string) => new Date(`${local}+03:00`)

describe('moscowBucketStart (SC-3)', () => {
  const lateNewYearsEve = new Date('2026-12-31T21:30:00Z') // 2027-01-01 00:30 MSK, a Friday

  it('puts 21:30Z on 31 Dec into January in Moscow', () => {
    expect(moscowBucketStart(lateNewYearsEve, 'month')).toBe('2027-01-01')
  })

  it('puts it in the Moscow week starting Monday 2026-12-28', () => {
    expect(moscowBucketStart(lateNewYearsEve, 'week')).toBe('2026-12-28')
  })

  it('a Monday 00:10 MSK starts its own week; a Sunday 23:50 MSK belongs to the previous one', () => {
    expect(moscowBucketStart(msk('2026-12-14T00:10:00'), 'week')).toBe('2026-12-14')
    expect(moscowBucketStart(msk('2026-12-13T23:50:00'), 'week')).toBe('2026-12-07')
  })
})

describe('sumByBucket', () => {
  it('sums values per bucket, ascending, skipping empty buckets', () => {
    const rows = [
      { at: msk('2026-12-15T10:00:00'), value: 100 },
      { at: msk('2026-12-01T10:00:00'), value: 5 },
      { at: msk('2026-12-16T10:00:00'), value: 50 },
    ]
    expect(sumByBucket(rows, 'week')).toEqual([
      { bucket: '2026-11-30', value: 5 },
      { bucket: '2026-12-14', value: 150 },
    ])
  })

  it('returns [] for no rows', () => {
    expect(sumByBucket([], 'month')).toEqual([])
  })
})

describe('median (SC-10)', () => {
  it('odd count → middle value', () => {
    expect(median([40, 2, 10])).toBe(10)
  })
  it('even count → mean of the two middle values, rounded', () => {
    expect(median([1, 2, 4, 9])).toBe(3)
  })
  it('empty → null', () => {
    expect(median([])).toBeNull()
  })
})

describe('computeRevenue (SC-2, SC-4)', () => {
  const at = msk('2026-12-10T12:00:00')
  const order = (over: Partial<Parameters<typeof computeRevenue>[0][number]>) => ({
    totalKopecks: 100_000, paidAt: at, paymentIssue: null, paymentIssueResolvedAt: null, ...over,
  })

  it('totals the given paid orders and buckets them by payment date', () => {
    const r = computeRevenue([order({}), order({ totalKopecks: 50_000 })], 'week')
    expect(r.totalKopecks).toBe(150_000)
    expect(r.orderCount).toBe(2)
    expect(r.byBucket).toEqual([{ bucket: '2026-12-07', value: 150_000 }])
  })

  it('an unresolved payment issue counts in revenue AND in needsReview', () => {
    const r = computeRevenue([order({ paymentIssue: 'amount mismatch' }), order({})], 'week')
    expect(r.totalKopecks).toBe(200_000)
    expect(r.needsReview).toEqual({ count: 1, kopecks: 100_000 })
  })

  it('a resolved payment issue counts only in revenue', () => {
    const r = computeRevenue([order({ paymentIssue: 'oversell', paymentIssueResolvedAt: at })], 'week')
    expect(r.totalKopecks).toBe(100_000)
    expect(r.needsReview).toEqual({ count: 0, kopecks: 0 })
  })

  it('no orders → zeros and no buckets', () => {
    expect(computeRevenue([], 'month')).toEqual({
      totalKopecks: 0, orderCount: 0, byBucket: [], needsReview: { count: 0, kopecks: 0 },
    })
  })
})

describe('revenueByWalk (SC-5)', () => {
  it('sums quantity × unit price per walk, highest first', () => {
    const rows = revenueByWalk([
      { walkId: 'a', quantity: 2, unitPriceKopecks: 150_000 },
      { walkId: 'b', quantity: 1, unitPriceKopecks: 500_000 },
      { walkId: 'a', quantity: 1, unitPriceKopecks: 150_000 },
    ])
    expect(rows).toEqual([
      { walkId: 'b', kopecks: 500_000, units: 1 },
      { walkId: 'a', kopecks: 450_000, units: 3 },
    ])
  })

  it('is exact above 2^31 kopecks', () => {
    const [row] = revenueByWalk([
      { walkId: 'a', quantity: 1000, unitPriceKopecks: 2_000_000 },
      { walkId: 'a', quantity: 1000, unitPriceKopecks: 2_000_001 },
    ])
    expect(row.kopecks).toBe(4_000_001_000)
  })

  it('a free walk still counts its units', () => {
    expect(revenueByWalk([{ walkId: 'f', quantity: 4, unitPriceKopecks: 0 }])).toEqual([{ walkId: 'f', kopecks: 0, units: 4 }])
  })
})

describe('computeAbandonment (SC-8)', () => {
  const now = new Date('2026-12-21T10:00:00Z')
  const past = new Date('2026-12-21T09:00:00Z')
  const future = new Date('2026-12-21T10:10:00Z')

  it('6 paid, 2 failed, 1 expired, 1 stale pending, 2 still holding → 4/10 = 40%, 2 in progress', () => {
    const orders = [
      ...Array.from({ length: 6 }, () => ({ status: 'PAID' as const, expiresAt: past })),
      { status: 'FAILED' as const, expiresAt: past },
      { status: 'FAILED' as const, expiresAt: past },
      { status: 'EXPIRED' as const, expiresAt: past },
      { status: 'PENDING' as const, expiresAt: past },
      { status: 'AWAITING_PAYMENT' as const, expiresAt: future },
      { status: 'AWAITING_PAYMENT' as const, expiresAt: future },
    ]
    expect(computeAbandonment(orders, now)).toEqual({ paid: 6, notPaid: 4, inProgress: 2, rate: 0.4 })
  })

  it('no settled orders → rate null', () => {
    expect(computeAbandonment([{ status: 'PENDING', expiresAt: future }], now)).toEqual({ paid: 0, notPaid: 0, inProgress: 1, rate: null })
  })
})

describe('fillRate (SC-7)', () => {
  it('8 of 10 → 0.8; 12 of 10 → 1.2 (oversell shown as is)', () => {
    expect(fillRate(8, 10)).toBe(0.8)
    expect(fillRate(12, 10)).toBe(1.2)
  })
  it('capacity 0 → null', () => {
    expect(fillRate(3, 0)).toBeNull()
  })
})

describe('computeTicketMix (SC-9)', () => {
  it('sums units per type name, labels NULL separately, share of all units', () => {
    const r = computeTicketMix([
      { ticketTypeName: 'Взрослый', quantity: 3, hasBinoculars: true },
      { ticketTypeName: 'Детский', quantity: 1, hasBinoculars: false },
      { ticketTypeName: 'Взрослый', quantity: 2, hasBinoculars: null },
      { ticketTypeName: null, quantity: 2, hasBinoculars: null },
    ])
    expect(r.totalUnits).toBe(8)
    expect(r.types).toEqual([
      { name: 'Взрослый', units: 5, share: 5 / 8 },
      { name: null, units: 2, share: 2 / 8 },
      { name: 'Детский', units: 1, share: 1 / 8 },
    ])
  })

  it('binocular share = true units / non-null units (NULL excluded)', () => {
    const r = computeTicketMix([
      { ticketTypeName: 'A', quantity: 3, hasBinoculars: true },
      { ticketTypeName: 'A', quantity: 1, hasBinoculars: false },
      { ticketTypeName: 'A', quantity: 10, hasBinoculars: null },
    ])
    expect(r.binocularShare).toBe(0.75)
    expect(r.binocularUnits).toBe(3)
  })

  it('no non-null binocular rows → null', () => {
    expect(computeTicketMix([{ ticketTypeName: 'A', quantity: 1, hasBinoculars: null }]).binocularShare).toBeNull()
  })
})

describe('computeRepeat (SC-10)', () => {
  const d = (day: string) => msk(`${day}T12:00:00`)

  it('a buyer with an earlier out-of-range purchase is repeat; the gap uses full history', () => {
    const r = computeRepeat(['u1', 'u2'], [
      { userId: 'u1', paidAt: d('2026-12-01') },
      { userId: 'u1', paidAt: d('2026-12-11') },
      { userId: 'u2', paidAt: d('2026-12-15') },
    ])
    expect(r).toEqual({ buyers: 2, repeat: 1, share: 0.5, medianGapDays: 10 })
  })

  it('median over all consecutive gaps of repeat buyers: {2, 10, 40} → 10', () => {
    const r = computeRepeat(['a', 'b'], [
      { userId: 'a', paidAt: d('2026-10-01') },
      { userId: 'a', paidAt: d('2026-10-03') },
      { userId: 'a', paidAt: d('2026-11-12') },
      { userId: 'b', paidAt: d('2026-12-01') },
      { userId: 'b', paidAt: d('2026-12-11') },
    ])
    expect(r.medianGapDays).toBe(10)
    expect(r.repeat).toBe(2)
  })

  it('same-day second purchase is a repeat with gap 0', () => {
    expect(computeRepeat(['u'], [
      { userId: 'u', paidAt: msk('2026-12-10T09:00:00') },
      { userId: 'u', paidAt: msk('2026-12-10T18:00:00') },
    ])).toEqual({ buyers: 1, repeat: 1, share: 1, medianGapDays: 0 })
  })

  it('no repeat buyers → median null; no buyers → share null', () => {
    expect(computeRepeat(['u'], [{ userId: 'u', paidAt: d('2026-12-10') }])).toEqual({ buyers: 1, repeat: 0, share: 0, medianGapDays: null })
    expect(computeRepeat([], [])).toEqual({ buyers: 0, repeat: 0, share: null, medianGapDays: null })
  })
})

describe('computeLeadTime (SC-11)', () => {
  it('paid 1 Dec 14:00 for a walk on 5 Dec 10:00 → 4 days, bucket 4-7', () => {
    const r = computeLeadTime([{ paidAt: msk('2026-12-01T14:00:00'), startsAt: msk('2026-12-05T10:00:00') }])
    expect(r.medianDays).toBe(4)
    expect(r.buckets.find(b => b.key === '4-7')?.count).toBe(1)
  })

  it('lists all five buckets in order, zeros included', () => {
    const r = computeLeadTime([])
    expect(r.buckets.map(b => b.key)).toEqual(['0', '1-3', '4-7', '8-14', '15+'])
    expect(r.buckets.every(b => b.count === 0)).toBe(true)
    expect(r.medianDays).toBeNull()
    expect(r.paidAfterStart).toBe(0)
  })

  it('paid after the walk started → bucket 0 and counted in paidAfterStart', () => {
    const r = computeLeadTime([{ paidAt: msk('2026-12-06T12:00:00'), startsAt: msk('2026-12-05T10:00:00') }])
    expect(r.buckets.find(b => b.key === '0')?.count).toBe(1)
    expect(r.paidAfterStart).toBe(1)
    expect(r.medianDays).toBe(0)
  })

  it('median is per item: 0, 2, 20 → 2; bucket edges 3 / 14 / 15', () => {
    const start = msk('2026-12-20T10:00:00')
    const paid = (daysBefore: number) => new Date(start.getTime() - daysBefore * 86_400_000)
    const r = computeLeadTime([0, 2, 20].map(n => ({ paidAt: paid(n), startsAt: start })))
    expect(r.medianDays).toBe(2)
    const edges = computeLeadTime([3, 14, 15].map(n => ({ paidAt: paid(n), startsAt: start })))
    expect(edges.buckets.map(b => b.count)).toEqual([0, 1, 0, 1, 1])
  })
})

describe('countRequestsByType (SC-12)', () => {
  it('lists all seven types with 0 where absent and the total', () => {
    const r = countRequestsByType([{ type: 'QUESTION', count: 3 }, { type: 'EXPEDITION', count: 2 }])
    expect(r.total).toBe(5)
    expect(r.byType.map(t => t.type)).toEqual([
      'EXPEDITION', 'CERTIFICATE', 'QUESTION', 'PRIVATE_WALK', 'PRIVATE_CONSULTATION', 'PRIVATE_LECTURE', 'BIRDID',
    ])
    expect(r.byType.find(t => t.type === 'CERTIFICATE')?.count).toBe(0)
    expect(r.byType.find(t => t.type === 'QUESTION')?.count).toBe(3)
  })
})
