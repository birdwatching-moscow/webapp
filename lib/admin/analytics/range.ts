import { z } from 'zod'
import type { Granularity } from '@/types/analytics'

type RawParams = Record<string, string | string[] | undefined>

export const DEFAULT_RANGE_DAYS = 30
export const MAX_RANGE_DAYS = 366
export const DEFAULT_GRANULARITY: Granularity = 'week'

const MS_PER_DAY = 24 * 60 * 60 * 1000
/** Moscow has been on UTC+3 all year round since 2014. */
const MOSCOW_OFFSET_MS = 3 * 60 * 60 * 1000

export interface AnalyticsRange {
  /** Inclusive Moscow calendar dates, `YYYY-MM-DD`. */
  from: string
  to: string
  granularity: Granularity
  /** `from` 00:00 MSK. */
  fromUtc: Date
  /** The day after `to`, 00:00 MSK: the range is `[fromUtc, toUtcExclusive)`. */
  toUtcExclusive: Date
  /** A value was given in the address but rejected and replaced by the default. */
  adjusted: boolean
}

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v => {
  const d = new Date(`${v}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v
})

const granularitySchema = z.enum(['week', 'month'])

/** Midnight UTC of a `YYYY-MM-DD` date, used only for day arithmetic. */
const dayMs = (date: string) => Date.parse(`${date}T00:00:00Z`)
const isoOf = (ms: number) => new Date(ms).toISOString().slice(0, 10)
const moscowStart = (date: string) => new Date(dayMs(date) - MOSCOW_OFFSET_MS)

const moscowToday = (now: Date) => isoOf(now.getTime() + MOSCOW_OFFSET_MS)

const validRange = (from: unknown, to: unknown): { from: string; to: string } | null => {
  const f = isoDate.safeParse(from)
  const t = isoDate.safeParse(to)
  if (!f.success || !t.success) return null
  const days = (dayMs(t.data) - dayMs(f.data)) / MS_PER_DAY + 1
  return days >= 1 && days <= MAX_RANGE_DAYS ? { from: f.data, to: t.data } : null
}

export const parseAnalyticsParams = (raw: RawParams, now: Date = new Date()): AnalyticsRange => {
  let adjusted = false

  let range = validRange(raw.from, raw.to)
  if (!range) {
    if (raw.from !== undefined || raw.to !== undefined) adjusted = true
    const to = moscowToday(now)
    range = { from: isoOf(dayMs(to) - (DEFAULT_RANGE_DAYS - 1) * MS_PER_DAY), to }
  }

  const g = granularitySchema.safeParse(raw.granularity)
  if (!g.success && raw.granularity !== undefined) adjusted = true
  const granularity = g.success ? g.data : DEFAULT_GRANULARITY

  return {
    ...range,
    granularity,
    fromUtc: moscowStart(range.from),
    toUtcExclusive: new Date(moscowStart(range.to).getTime() + MS_PER_DAY),
    adjusted,
  }
}
