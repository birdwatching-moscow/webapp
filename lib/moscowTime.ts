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

/** Moscow has been on UTC+3 all year round since 2014. */
const MOSCOW_UTC_OFFSET = '+03:00'
const DATETIME_LOCAL_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/

const datetimeLocalFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: MOSCOW_TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

/** A stored instant as an `<input type="datetime-local">` value in Moscow time: «2026-12-20T09:00». */
export const toMoscowDatetimeLocal = (d: Date): string => {
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    datetimeLocalFormatter.formatToParts(d).find(p => p.type === type)?.value ?? ''
  return `${part('year')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}`
}

/** A stored instant as ISO 8601 in Moscow time with its offset: «2027-04-12T08:00:00+03:00». */
export const toMoscowIsoString = (d: Date): string =>
  `${toMoscowDatetimeLocal(d)}:${String(d.getUTCSeconds()).padStart(2, '0')}${MOSCOW_UTC_OFFSET}`

/** Reads an `<input type="datetime-local">` value as Moscow time, whatever the server time zone. */
export const parseMoscowDatetimeLocal = (value: string): Date =>
  DATETIME_LOCAL_PATTERN.test(value) ? new Date(`${value}:00${MOSCOW_UTC_OFFSET}`) : new Date(NaN)

/** Whole Moscow calendar days from `from` to `to` (e.g. 13 Dec 23:00 → 14 Dec 08:00 = 1). */
export const moscowDayDiff = (from: Date, to: Date): number => {
  const day = (d: Date) => Date.parse(`${isoDayFormatter.format(d)}T00:00:00Z`)
  return Math.round((day(to) - day(from)) / MS_PER_DAY)
}
