import { z } from 'zod'
import type { Granularity } from '@/types/analytics'

type RawParams = Record<string, string | string[] | undefined>

export const DEFAULT_RANGE_DAYS = 30
export const MAX_RANGE_DAYS = 366
export const DEFAULT_GRANULARITY: Granularity = 'week'
/** Weeks over several years make tables too long, so «За всё время» defaults to months. */
export const ALL_TIME_GRANULARITY: Granularity = 'month'
/** `?period=all` selects all time. */
export const ALL_TIME_PERIOD = 'all'
/** Earlier than any order the site can have. */
const ALL_TIME_START = new Date(0)

const MS_PER_DAY = 24 * 60 * 60 * 1000
/** Moscow has been on UTC+3 all year round since 2014. */
const MOSCOW_OFFSET_MS = 3 * 60 * 60 * 1000

export interface AnalyticsRange {
  /** Inclusive Moscow calendar dates, `YYYY-MM-DD`; `from` is null for all time. */
  from: string | null
  to: string
  allTime: boolean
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

/** Today's Moscow calendar date, `YYYY-MM-DD`. */
export const moscowToday = (now: Date = new Date()) => isoOf(now.getTime() + MOSCOW_OFFSET_MS)

/** `YYYY-MM-DD` shifted by whole days (negative = earlier). */
export const addDays = (date: string, days: number) => isoOf(dayMs(date) + days * MS_PER_DAY)

const validRange = (from: unknown, to: unknown): { from: string; to: string } | null => {
  const f = isoDate.safeParse(from)
  const t = isoDate.safeParse(to)
  if (!f.success || !t.success) return null
  const days = (dayMs(t.data) - dayMs(f.data)) / MS_PER_DAY + 1
  return days >= 1 && days <= MAX_RANGE_DAYS ? { from: f.data, to: t.data } : null
}

/** Absent, or sent blank by the form (all-time mode leaves the date inputs empty). */
const isBlank = (v: RawParams[string]) => v === undefined || v === ''

const endOfMoscowDay = (date: string) => new Date(moscowStart(date).getTime() + MS_PER_DAY)

export const parseAnalyticsParams = (raw: RawParams, now: Date = new Date()): AnalyticsRange => {
  let adjusted = false
  const today = moscowToday(now)

  const g = granularitySchema.safeParse(raw.granularity)
  if (!g.success && raw.granularity !== undefined) adjusted = true

  // Dates the admin actually entered win over period=all (dates + «Показать» leave all time)
  const entered = validRange(raw.from, raw.to)
  if (raw.period === ALL_TIME_PERIOD && !entered) {
    return {
      from: null,
      to: today,
      allTime: true,
      granularity: g.success ? g.data : ALL_TIME_GRANULARITY,
      fromUtc: ALL_TIME_START,
      toUtcExclusive: endOfMoscowDay(today),
      adjusted,
    }
  }
  if (raw.period !== undefined && raw.period !== ALL_TIME_PERIOD) adjusted = true

  let range = entered
  if (!range) {
    if (!isBlank(raw.from) || !isBlank(raw.to)) adjusted = true
    range = { from: isoOf(dayMs(today) - (DEFAULT_RANGE_DAYS - 1) * MS_PER_DAY), to: today }
  }

  return {
    ...range,
    allTime: false,
    granularity: g.success ? g.data : DEFAULT_GRANULARITY,
    fromUtc: moscowStart(range.from),
    toUtcExclusive: endOfMoscowDay(range.to),
    adjusted,
  }
}
