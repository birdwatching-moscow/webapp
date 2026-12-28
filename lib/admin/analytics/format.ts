import type { Granularity } from '@/types/analytics'

export const NO_VALUE = '—'

const PERCENT = 100

/** «14 дек», «4 мая»: genitive, after a day number. */
const MONTHS_GENITIVE = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'] as const
/** «май 2027»: nominative, a month on its own. */
const MONTHS_NOMINATIVE = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'] as const

export const formatPercent = (rate: number | null): string =>
  rate === null || !Number.isFinite(rate) ? NO_VALUE : `${Math.round(rate * PERCENT)}%`

/** Label for a bucket start (`YYYY-MM-DD`): «нед. 28 дек» or «янв 2027». */
export const formatBucketLabel = (bucket: string, granularity: Granularity): string => {
  const [year, month, day] = bucket.split('-').map(Number)
  return granularity === 'week'
    ? `нед. ${day} ${MONTHS_GENITIVE[month - 1]}`
    : `${MONTHS_NOMINATIVE[month - 1]} ${year}`
}

const dayMonth = (date: string) => {
  const [, month, day] = date.split('-').map(Number)
  return `${day} ${MONTHS_GENITIVE[month - 1]}`
}

/** «1 дек – 31 дек 2026»; when the years differ, both are shown: «1 дек 2025 – 31 янв 2026». */
export const formatRangeLabel = (from: string, to: string): string => {
  const [fromYear, toYear] = [from.slice(0, 4), to.slice(0, 4)]
  const start = fromYear === toYear ? dayMonth(from) : `${dayMonth(from)} ${fromYear}`
  return `${start} – ${dayMonth(to)} ${toYear}`
}

export const formatDays = (days: number | null): string => (days === null ? NO_VALUE : `${days} дн.`)

const CONVERSION_DECIMALS = 1

/** «1,0%», «0,3%», «250,0%»: one decimal, since conversion is usually a few percent; null → «—». */
export const formatConversion = (rate: number | null): string =>
  rate === null || !Number.isFinite(rate)
    ? NO_VALUE
    : `${(rate * PERCENT).toFixed(CONVERSION_DECIMALS).replace('.', ',')}%`

/** «21 дек 2026». */
export const formatDayLabel = (date: string): string => `${dayMonth(date)} ${date.slice(0, 4)}`
