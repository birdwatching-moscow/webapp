import { ROUTES } from '@/utils/routes'
import type { Granularity } from '@/types/analytics'
import { addDays, ALL_TIME_PERIOD, type AnalyticsRange } from './range'

export interface FilterLink {
  label: string
  href: string
  current: boolean
}

/** Presets ending today; `days` counts today. «12 месяцев» = the same date a year ago + 1 day. */
const DAY_PRESETS = [
  { label: '7 дней', days: 7 },
  { label: '30 дней', days: 30 },
  { label: '90 дней', days: 90 },
] as const
const YEAR_LABEL = '12 месяцев'
const ALL_TIME_LABEL = 'Всё время'

const STEPS: { label: string; granularity: Granularity }[] = [
  { label: 'По неделям', granularity: 'week' },
  { label: 'По месяцам', granularity: 'month' },
]

const rangeHref = (from: string, to: string, granularity: Granularity) =>
  `${ROUTES.admin.analytics}?from=${from}&to=${to}&granularity=${granularity}`

const yearAgoPlusDay = (today: string) => {
  const d = new Date(`${today}T00:00:00Z`)
  d.setUTCFullYear(d.getUTCFullYear() - 1)
  return addDays(d.toISOString().slice(0, 10), 1)
}

/** One-click links of the filter panel: period presets and the step, each marking the current option. */
export const buildFilterLinks = (range: AnalyticsRange, today: string) => {
  const g = range.granularity
  const presets = [
    ...DAY_PRESETS.map(p => ({ label: p.label, from: addDays(today, 1 - p.days) })),
    { label: YEAR_LABEL, from: yearAgoPlusDay(today) },
  ]

  const periods: FilterLink[] = [
    ...presets.map(p => ({
      label: p.label,
      href: rangeHref(p.from, today, g),
      current: !range.allTime && range.from === p.from && range.to === today,
    })),
    { label: ALL_TIME_LABEL, href: `${ROUTES.admin.analytics}?period=${ALL_TIME_PERIOD}`, current: range.allTime },
  ]

  const steps: FilterLink[] = STEPS.map(s => ({
    label: s.label,
    href: range.allTime || range.from === null
      ? `${ROUTES.admin.analytics}?period=${ALL_TIME_PERIOD}&granularity=${s.granularity}`
      : rangeHref(range.from, range.to, s.granularity),
    current: g === s.granularity,
  }))

  return { periods, steps, isCustom: !periods.some(p => p.current) }
}
