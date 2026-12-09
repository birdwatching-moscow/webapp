export const MOSCOW_TZ = 'Europe/Moscow'

const MS_PER_DAY = 24 * 60 * 60 * 1000

const dayMonthFormatter = new Intl.DateTimeFormat('ru-RU', { timeZone: MOSCOW_TZ, day: 'numeric', month: 'long' })
const timeFormatter = new Intl.DateTimeFormat('ru-RU', { timeZone: MOSCOW_TZ, hour: '2-digit', minute: '2-digit' })
const weekdayFormatter = new Intl.DateTimeFormat('ru-RU', { timeZone: MOSCOW_TZ, weekday: 'long' })
const yearFormatter = new Intl.DateTimeFormat('ru-RU', { timeZone: MOSCOW_TZ, year: 'numeric' })
const isoDayFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: MOSCOW_TZ, year: 'numeric', month: '2-digit', day: '2-digit' })

/** «14 декабря» in Moscow time. */
export const formatMoscowDayMonth = (d: Date): string => dayMonthFormatter.format(d)

/** «10:00» in Moscow time. */
export const formatMoscowTime = (d: Date): string => timeFormatter.format(d)

/** «понедельник, 14 декабря 2026» in Moscow time. */
export const formatMoscowLongDate = (d: Date): string =>
  `${weekdayFormatter.format(d)}, ${dayMonthFormatter.format(d)} ${yearFormatter.format(d).replace(/\D/g, '')}`

/** Whole Moscow calendar days from `from` to `to` (e.g. 13 Dec 23:00 → 14 Dec 08:00 = 1). */
export const moscowDayDiff = (from: Date, to: Date): number => {
  const day = (d: Date) => Date.parse(`${isoDayFormatter.format(d)}T00:00:00Z`)
  return Math.round((day(to) - day(from)) / MS_PER_DAY)
}
