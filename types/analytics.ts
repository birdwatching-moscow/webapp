import type { EventStatus, RequestType } from '@/lib/enums'

export type Granularity = 'week' | 'month'

export interface BucketValue {
  /** Bucket start as a Moscow calendar date, `YYYY-MM-DD` (a Monday for weeks, the 1st for months). */
  bucket: string
  value: number
}

export interface RevenueResult {
  totalKopecks: number
  orderCount: number
  byBucket: BucketValue[]
  /** Paid orders with an unresolved payment issue: counted in revenue and listed here too. */
  needsReview: { count: number; kopecks: number }
}

export interface WalkRevenueRow {
  walkId: string
  title: string
  status: EventStatus
  kopecks: number
  units: number
}

export interface FillRow {
  walkId: string
  title: string
  /** ISO instant, serialisable across the server/client boundary. */
  startsAt: string
  capacity: number
  sold: number
  rate: number | null
}

/** How fast one walk sold out (walk-sell-out-speed). Shares may exceed 1 (oversell). */
export interface SellOutRow {
  walkId: string
  title: string
  /** ISO instant, serialisable across the server/client boundary. */
  startsAt: string
  capacity: number
  /** Paid seats (dated or not) ≥ capacity > 0. */
  soldOut: boolean
  /** Whole Moscow days from the payment that filled the walk to its start; null = not sold out or moment unknown. */
  daysBeforeStart: number | null
  /** Share of capacity paid by the end of the 7th / 1st Moscow day before the start; null = mark not reached or capacity 0. */
  shareAt7: number | null
  shareAt1: number | null
}

export interface SellOutResult {
  /** Newest start first, capped at TABLE_ROW_LIMIT. */
  rows: SellOutRow[]
  /** All walks in the set; the summary counts all of them. */
  total: number
  soldOutCount: number
  /** Median days before start over sold-out walks with a known moment. */
  medianDays: number | null
}

export interface AbandonmentResult {
  paid: number
  notPaid: number
  inProgress: number
  rate: number | null
}

export interface TicketMixResult {
  /** `name: null` = orders placed before the ticket type was recorded. */
  types: { name: string | null; units: number; share: number }[]
  totalUnits: number
  binocularShare: number | null
  binocularUnits: number
}

export interface RepeatResult {
  buyers: number
  repeat: number
  share: number | null
  medianGapDays: number | null
}

export type LeadTimeBucketKey = '0' | '1-3' | '4-7' | '8-14' | '15+'

export interface LeadTimeResult {
  medianDays: number | null
  buckets: { key: LeadTimeBucketKey; count: number }[]
  paidAfterStart: number
}

export interface RequestsResult {
  total: number
  byType: { type: RequestType; count: number }[]
}

/**
 * New first-touch visitors and paid orders ÷ visitors. `visitors: null` = not counted (no source recorded,
 * the unknown row); `conversion: null` when visitors is 0 or null. Conversion may exceed 1.
 */
export interface VisitorFigures {
  visitors: number | null
  conversion: number | null
}

export interface SourcesResult {
  /** By channel: revenue, then visitors, then orders desc; `share` of revenue, null when the total is 0. */
  channels: ({ label: string; orders: number; kopecks: number; share: number | null } & VisitorFigures)[]
  /** Top campaigns by revenue (same name from two channels = two rows). */
  campaigns: ({ campaign: string; channel: string; orders: number; kopecks: number } & VisitorFigures)[]
  campaignsTotal: number
  totalKopecks: number
  /** Orders with nothing recorded. */
  unknownOrders: number
  orders: number
  /** Earliest Moscow day with any counted visit (`YYYY-MM-DD`), null when none yet. */
  countingStartedOn: string | null
}

export interface AnalyticsData {
  revenue: RevenueResult & { missingPaidAt: number }
  walkRevenue: { rows: WalkRevenueRow[]; total: number }
  fill: { rows: FillRow[]; total: number }
  sellOut: SellOutResult
  abandonment: AbandonmentResult
  ticketMix: TicketMixResult
  repeat: RepeatResult
  leadTime: LeadTimeResult
  requests: RequestsResult
  signups: { total: number; byBucket: BucketValue[] }
  sources: SourcesResult
}
