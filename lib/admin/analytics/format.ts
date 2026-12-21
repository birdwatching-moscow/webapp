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

export const formatDays = (days: number | null): string => (days === null ? NO_VALUE : `${days} дн.`)
