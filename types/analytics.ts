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

export interface AnalyticsData {
  revenue: RevenueResult & { missingPaidAt: number }
  walkRevenue: { rows: WalkRevenueRow[]; total: number }
  fill: { rows: FillRow[]; total: number }
  abandonment: AbandonmentResult
  ticketMix: TicketMixResult
  repeat: RepeatResult
  leadTime: LeadTimeResult
  requests: RequestsResult
  signups: { total: number; byBucket: BucketValue[] }
}
