import { prisma } from '@/lib/prisma'
import type { AnalyticsData, FillRow } from '@/types/analytics'
import type { AnalyticsRange } from './range'
import {
  computeAbandonment,
  computeLeadTime,
  computeRepeat,
  computeRevenue,
  computeSellOut,
  computeTicketMix,
  countRequestsByType,
  fillRate,
  revenueByWalk,
  sumByBucket,
} from './compute'

import { TABLE_ROW_LIMIT } from './constants'
import { computeSources } from './sources'

export { TABLE_ROW_LIMIT }

const FILL_STATUSES = ['ACTIVE', 'PAST'] as const
const ISO_DATE_LENGTH = 10

/** A `YYYY-MM-DD` Moscow calendar date as the value of a `@db.Date` column (UTC midnight). */
const calendarDay = (date: string) => new Date(`${date}T00:00:00Z`)
const isoDate = (day: Date) => day.toISOString().slice(0, ISO_DATE_LENGTH)

/**
 * All dashboard metrics for one range. Each query selects only the fields its metric needs;
 * the arithmetic lives in `compute.ts` (pure, unit-tested). No raw SQL.
 */
export async function getAnalytics(range: AnalyticsRange, now: Date = new Date()): Promise<AnalyticsData> {
  const inRange = { gte: range.fromUtc, lt: range.toUtcExclusive }

  const [paidOrders, missingPaidAt, paidItems, createdOrders, walks, requestGroups, users, sourceOrders, visitGroups, firstVisit] =
    await Promise.all([
    prisma.order.findMany({
      where: { status: 'PAID', paidAt: inRange },
      select: { userId: true, totalKopecks: true, paidAt: true, paymentIssue: true, paymentIssueResolvedAt: true },
    }),
    prisma.order.count({ where: { status: 'PAID', paidAt: null, createdAt: inRange } }),
    prisma.orderItem.findMany({
      where: { order: { status: 'PAID', paidAt: inRange } },
      select: {
        walkId: true,
        quantity: true,
        unitPriceKopecks: true,
        ticketTypeName: true,
        hasBinoculars: true,
        order: { select: { paidAt: true } },
        walk: { select: { title: true, status: true, startsAt: true } },
      },
    }),
    prisma.order.findMany({ where: { createdAt: inRange }, select: { status: true, expiresAt: true } }),
    prisma.walk.findMany({
      where: { startsAt: inRange, status: { in: [...FILL_STATUSES] } },
      select: { id: true, title: true, startsAt: true, capacity: true },
    }),
    prisma.request.groupBy({ by: ['type'], where: { createdAt: inRange }, _count: { _all: true } }),
    prisma.user.findMany({
      where: { role: 'USER', deletedAt: null, createdAt: inRange },
      select: { createdAt: true },
    }),
    // Source per paid order: no user fields, the report never ties a channel to a person
    prisma.order.findMany({
      where: { status: 'PAID', paidAt: inRange },
      select: { source: true, medium: true, campaign: true, referrerHost: true, totalKopecks: true },
    }),
    // Counted first visits per source in the range's Moscow days (all time: no day bound)
    prisma.sourceVisit.groupBy({
      by: ['source', 'medium', 'campaign', 'referrerHost'],
      where: range.from === null ? {} : { day: { gte: calendarDay(range.from), lte: calendarDay(range.to) } },
      _sum: { count: true },
    }),
    prisma.sourceVisit.aggregate({ _min: { day: true } }),
  ])

  const buyerIds = [...new Set(paidOrders.map(o => o.userId))]

  const walkIds = walks.map(w => w.id)
  const [seatGroups, history, datedSeats] = await Promise.all([
    walks.length === 0
      ? Promise.resolve([])
      : prisma.orderItem.groupBy({
        by: ['walkId'],
        where: { walkId: { in: walkIds }, order: { status: 'PAID' } },
        _sum: { quantity: true },
      }),
    buyerIds.length === 0
      ? Promise.resolve([])
      : prisma.order.findMany({
        where: { status: 'PAID', userId: { in: buyerIds }, paidAt: { not: null } },
        select: { userId: true, paidAt: true },
      }),
    // Sell-out timing: every paid seat of the selected walks with its payment time, one query for all walks
    walks.length === 0
      ? Promise.resolve([])
      : prisma.orderItem.findMany({
        where: { walkId: { in: walkIds }, order: { status: 'PAID', paidAt: { not: null } } },
        select: { walkId: true, quantity: true, order: { select: { paidAt: true } } },
      }),
  ])

  // Per-walk revenue, with title and status from the items themselves
  const walkInfo = new Map(paidItems.map(i => [i.walkId, i.walk]))
  const walkRows = revenueByWalk(paidItems).map(r => {
    const info = walkInfo.get(r.walkId)
    return { ...r, title: info?.title ?? '', status: info?.status ?? 'ACTIVE' }
  })

  // Fill rate, newest start first
  const sold = new Map(seatGroups.map(g => [g.walkId, g._sum.quantity ?? 0]))
  const fillRows: FillRow[] = [...walks]
    .sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime())
    .map(w => {
      const seats = sold.get(w.id) ?? 0
      return {
        walkId: w.id,
        title: w.title,
        startsAt: w.startsAt.toISOString(),
        capacity: w.capacity,
        sold: seats,
        rate: fillRate(seats, w.capacity),
      }
    })

  const leadItems = paidItems.flatMap(i => (i.order.paidAt ? [{ paidAt: i.order.paidAt, startsAt: i.walk.startsAt }] : []))
  const paidHistory = history.flatMap(h => (h.paidAt ? [{ userId: h.userId, paidAt: h.paidAt }] : []))

  return {
    revenue: { ...computeRevenue(paidOrders, range.granularity), missingPaidAt },
    walkRevenue: { rows: walkRows.slice(0, TABLE_ROW_LIMIT), total: walkRows.length },
    fill: { rows: fillRows.slice(0, TABLE_ROW_LIMIT), total: fillRows.length },
    sellOut: computeSellOut(
      walks,
      sold,
      datedSeats.flatMap(d => (d.order.paidAt ? [{ walkId: d.walkId, quantity: d.quantity, paidAt: d.order.paidAt }] : [])),
      now,
    ),
    abandonment: computeAbandonment(createdOrders, now),
    ticketMix: computeTicketMix(paidItems),
    repeat: computeRepeat(buyerIds, paidHistory),
    leadTime: computeLeadTime(leadItems),
    requests: countRequestsByType(requestGroups.map(g => ({ type: g.type, count: g._count._all }))),
    signups: {
      total: users.length,
      byBucket: sumByBucket(users.map(u => ({ at: u.createdAt, value: 1 })), range.granularity),
    },
    sources: {
      ...computeSources(sourceOrders, visitGroups.map(g => ({
        source: g.source || null,
        medium: g.medium || null,
        campaign: g.campaign || null,
        referrerHost: g.referrerHost || null,
        visitors: g._sum.count ?? 0,
      }))),
      countingStartedOn: firstVisit._min.day ? isoDate(firstVisit._min.day) : null,
    },
  }
}
