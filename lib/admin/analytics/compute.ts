import type { OrderStatus } from '@/generated/prisma/client'
import { effectiveOrderStatus } from '@/lib/admin/userPurchases'
import { RequestType } from '@/lib/enums'
import { moscowDayDiff } from '@/lib/moscowTime'
import { TABLE_ROW_LIMIT } from './constants'
import type {
  AbandonmentResult,
  BucketValue,
  Granularity,
  LeadTimeBucketKey,
  LeadTimeResult,
  RepeatResult,
  RequestsResult,
  RevenueResult,
  SellOutResult,
  SellOutRow,
  TicketMixResult,
} from '@/types/analytics'

/** Moscow has been on UTC+3 all year round since 2014. */
const MOSCOW_OFFSET_MS = 3 * 60 * 60 * 1000
const MS_PER_DAY = 24 * 60 * 60 * 1000
/** `getUTCDay()` numbering: Sunday = 0, Monday = 1. */
const DAYS_FROM_MONDAY = (utcDay: number) => (utcDay + 6) % 7

/** Start of the Moscow week (Monday) or month containing `at`, as `YYYY-MM-DD`. */
export const moscowBucketStart = (at: Date, granularity: Granularity): string => {
  const local = new Date(at.getTime() + MOSCOW_OFFSET_MS)
  if (granularity === 'month') {
    return `${local.toISOString().slice(0, 7)}-01`
  }
  const monday = new Date(local.getTime() - DAYS_FROM_MONDAY(local.getUTCDay()) * MS_PER_DAY)
  return monday.toISOString().slice(0, 10)
}

/** Sums values per Moscow bucket, ascending; buckets without rows are omitted. */
export const sumByBucket = (rows: { at: Date; value: number }[], granularity: Granularity): BucketValue[] => {
  const sums = new Map<string, number>()
  for (const { at, value } of rows) {
    const key = moscowBucketStart(at, granularity)
    sums.set(key, (sums.get(key) ?? 0) + value)
  }
  return [...sums.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([bucket, value]) => ({ bucket, value }))
}

/** Median; for an even count, the mean of the two middle values rounded to a whole number. */
export const median = (values: number[]): number | null => {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2)
}

const ratio = (part: number, whole: number): number | null => (whole === 0 ? null : part / whole)

interface PaidOrderRow {
  totalKopecks: number
  paidAt: Date | null
  paymentIssue: string | null
  paymentIssueResolvedAt: Date | null
}

/** Revenue of already-filtered PAID orders, bucketed by payment date. */
export const computeRevenue = (orders: PaidOrderRow[], granularity: Granularity): RevenueResult => {
  const needsReview = { count: 0, kopecks: 0 }
  let totalKopecks = 0
  const dated: { at: Date; value: number }[] = []

  for (const o of orders) {
    totalKopecks += o.totalKopecks
    if (o.paidAt) dated.push({ at: o.paidAt, value: o.totalKopecks })
    if (o.paymentIssue && !o.paymentIssueResolvedAt) {
      needsReview.count += 1
      needsReview.kopecks += o.totalKopecks
    }
  }

  return { totalKopecks, orderCount: orders.length, byBucket: sumByBucket(dated, granularity), needsReview }
}

/** Per-walk revenue (`quantity × unit price`) and units, highest revenue first. */
export const revenueByWalk = (
  items: { walkId: string; quantity: number; unitPriceKopecks: number }[],
): { walkId: string; kopecks: number; units: number }[] => {
  const byWalk = new Map<string, { walkId: string; kopecks: number; units: number }>()
  for (const { walkId, quantity, unitPriceKopecks } of items) {
    const row = byWalk.get(walkId) ?? { walkId, kopecks: 0, units: 0 }
    row.kopecks += quantity * unitPriceKopecks
    row.units += quantity
    byWalk.set(walkId, row)
  }
  return [...byWalk.values()].sort((a, b) => b.kopecks - a.kopecks)
}

/** Paid vs. not paid among orders created in range; orders still inside their payment window are left out. */
export const computeAbandonment = (
  orders: { status: OrderStatus; expiresAt: Date }[],
  now: Date,
): AbandonmentResult => {
  let paid = 0
  let notPaid = 0
  let inProgress = 0
  for (const o of orders) {
    const status = effectiveOrderStatus(o.status, o.expiresAt, now)
    if (status === 'PAID') paid += 1
    else if (status === 'PENDING' || status === 'AWAITING_PAYMENT') inProgress += 1
    else notPaid += 1
  }
  return { paid, notPaid, inProgress, rate: ratio(notPaid, paid + notPaid) }
}

/** Sold seats / capacity; may exceed 1 (oversell). Capacity 0 → null. */
export const fillRate = (sold: number, capacity: number): number | null => ratio(sold, capacity)

/** Moscow calendar days before the start at which the sell-out shares are taken. */
export const SELL_OUT_MARK_DAYS = { week: 7, day: 1 } as const

interface SellOutWalk {
  id: string
  title: string
  startsAt: Date
  capacity: number
}

interface DatedSeats {
  walkId: string
  quantity: number
  paidAt: Date
}

const sellOutRow = (w: SellOutWalk, paidSeats: number, dated: DatedSeats[], now: Date): SellOutRow => {
  const base = { walkId: w.id, title: w.title, startsAt: w.startsAt.toISOString(), capacity: w.capacity }
  if (w.capacity <= 0) return { ...base, soldOut: false, daysBeforeStart: null, shareAt7: null, shareAt1: null }

  const sorted = [...dated].sort((a, b) => a.paidAt.getTime() - b.paidAt.getTime())
  let cumulative = 0
  let soldOutAt: Date | null = null
  for (const s of sorted) {
    cumulative += s.quantity
    if (cumulative >= w.capacity) {
      soldOutAt = s.paidAt
      break
    }
  }

  const soldOut = paidSeats >= w.capacity
  const untilStart = moscowDayDiff(now, w.startsAt)
  const shareAt = (days: number): number | null => {
    if (untilStart >= days) return null // the closing day of the mark has not passed yet
    const seats = dated.reduce((sum, s) => (moscowDayDiff(s.paidAt, w.startsAt) >= days ? sum + s.quantity : sum), 0)
    return seats / w.capacity
  }

  return {
    ...base,
    soldOut,
    daysBeforeStart: soldOut && soldOutAt ? Math.max(0, moscowDayDiff(soldOutAt, w.startsAt)) : null,
    shareAt7: shareAt(SELL_OUT_MARK_DAYS.week),
    shareAt1: shareAt(SELL_OUT_MARK_DAYS.day),
  }
}

/**
 * How fast walks sold out. `paidSeats` = all paid seats per walk (dated or not, as in the fill block);
 * `dated` = paid items with a payment time, used for the moment and the shares. Summary over all walks, rows capped.
 */
export const computeSellOut = (
  walks: SellOutWalk[],
  paidSeats: Map<string, number>,
  dated: DatedSeats[],
  now: Date,
): SellOutResult => {
  const byWalk = new Map<string, DatedSeats[]>()
  for (const d of dated) byWalk.set(d.walkId, [...(byWalk.get(d.walkId) ?? []), d])

  const rows = [...walks]
    .sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime())
    .map(w => sellOutRow(w, paidSeats.get(w.id) ?? 0, byWalk.get(w.id) ?? [], now))
  const soldOut = rows.filter(r => r.soldOut)

  return {
    rows: rows.slice(0, TABLE_ROW_LIMIT),
    total: rows.length,
    soldOutCount: soldOut.length,
    medianDays: median(soldOut.flatMap(r => (r.daysBeforeStart === null ? [] : [r.daysBeforeStart]))),
  }
}

export const computeTicketMix = (
  items: { ticketTypeName: string | null; quantity: number; hasBinoculars: boolean | null }[],
): TicketMixResult => {
  const units = new Map<string | null, number>()
  let totalUnits = 0
  let binocularUnits = 0
  let binocularKnown = 0

  for (const { ticketTypeName, quantity, hasBinoculars } of items) {
    units.set(ticketTypeName, (units.get(ticketTypeName) ?? 0) + quantity)
    totalUnits += quantity
    if (hasBinoculars !== null) {
      binocularKnown += quantity
      if (hasBinoculars) binocularUnits += quantity
    }
  }

  const types = [...units.entries()]
    .map(([name, n]) => ({ name, units: n, share: n / totalUnits }))
    .sort((a, b) => b.units - a.units)

  return { types, totalUnits, binocularShare: ratio(binocularUnits, binocularKnown), binocularUnits }
}

/**
 * Repeat buyers among `buyerIds` (paid in range), from their full PAID `history`.
 * Gaps are whole Moscow calendar days between consecutive purchases, over all repeat buyers.
 */
export const computeRepeat = (buyerIds: string[], history: { userId: string; paidAt: Date }[]): RepeatResult => {
  const buyers = new Set(buyerIds)
  const byUser = new Map<string, Date[]>()
  for (const { userId, paidAt } of history) {
    if (!buyers.has(userId)) continue
    byUser.set(userId, [...(byUser.get(userId) ?? []), paidAt])
  }

  let repeat = 0
  const gaps: number[] = []
  for (const dates of byUser.values()) {
    if (dates.length < 2) continue
    repeat += 1
    const sorted = [...dates].sort((a, b) => a.getTime() - b.getTime())
    for (let i = 1; i < sorted.length; i++) gaps.push(moscowDayDiff(sorted[i - 1], sorted[i]))
  }

  return { buyers: buyers.size, repeat, share: ratio(repeat, buyers.size), medianGapDays: median(gaps) }
}

const LEAD_TIME_BUCKETS: { key: LeadTimeBucketKey; maxDays: number }[] = [
  { key: '0', maxDays: 0 },
  { key: '1-3', maxDays: 3 },
  { key: '4-7', maxDays: 7 },
  { key: '8-14', maxDays: 14 },
  { key: '15+', maxDays: Number.POSITIVE_INFINITY },
]

/** Whole Moscow days from payment to walk start, per order item; paid-after-start counts as 0. */
export const computeLeadTime = (items: { paidAt: Date; startsAt: Date }[]): LeadTimeResult => {
  const buckets = LEAD_TIME_BUCKETS.map(({ key }) => ({ key, count: 0 }))
  const days: number[] = []
  let paidAfterStart = 0

  for (const { paidAt, startsAt } of items) {
    if (paidAt > startsAt) paidAfterStart += 1
    const d = Math.max(0, moscowDayDiff(paidAt, startsAt))
    days.push(d)
    const index = LEAD_TIME_BUCKETS.findIndex(b => d <= b.maxDays)
    buckets[index].count += 1
  }

  return { medianDays: median(days), buckets, paidAfterStart }
}

/** All request types in a fixed order, zeros included. */
export const countRequestsByType = (groups: { type: RequestType; count: number }[]): RequestsResult => {
  const counts = new Map(groups.map(g => [g.type, g.count]))
  const byType = Object.values(RequestType).map(type => ({ type, count: counts.get(type) ?? 0 }))
  return { total: byType.reduce((sum, t) => sum + t.count, 0), byType }
}
