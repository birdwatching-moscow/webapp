// Dates in admin Excel exports are real Excel dates, so the team can sort and filter by them.
// Excel has no time zones: a cell shows exactly the wall-clock time it stores. So each instant is
// stored as the admin's local time (ExportButton sends the browser's zone as `?tz=`; a missing or
// unknown zone falls back to Moscow), and the column is formatted «dd.mm.yyyy hh:mm».

const FALLBACK_TIME_ZONE = 'Europe/Moscow'

/** Excel number format for a date-time column. */
export const EXCEL_DATE_TIME_FORMAT = 'dd.mm.yyyy hh:mm'

/** Column style for `ws.columns`: every cell in the column shows date and time. */
export const EXCEL_DATE_TIME_STYLE = { numFmt: EXCEL_DATE_TIME_FORMAT } as const

/** The `tz` query value if the runtime knows that zone, otherwise Moscow. */
export const resolveExportTimeZone = (raw: string | null | undefined): string => {
  if (!raw) return FALLBACK_TIME_ZONE
  try {
    new Intl.DateTimeFormat('ru-RU', { timeZone: raw })
    return raw
  } catch {
    return FALLBACK_TIME_ZONE
  }
}

const HOURS_IN_DAY = 24

/**
 * The instant's wall-clock time in `timeZone`, as a Date whose UTC fields hold it — what Excel
 * shows for the cell. Null (an empty cell) for a missing date.
 */
export const toExcelDateTime = (date: Date | null | undefined, timeZone: string): Date | null => {
  if (!date) return null
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date)
  const part = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find(p => p.type === type)?.value)
  return new Date(Date.UTC(
    part('year'), part('month') - 1, part('day'),
    part('hour') % HOURS_IN_DAY, part('minute'), part('second'),
  ))
}
