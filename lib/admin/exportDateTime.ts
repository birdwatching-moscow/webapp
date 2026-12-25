// Dates in admin Excel exports: «ДД.ММ.ГГГГ, ЧЧ:ММ» in the admin's time zone.
// ExportButton sends the browser's zone as `?tz=`; a missing or unknown zone falls back to Moscow.

const FALLBACK_TIME_ZONE = 'Europe/Moscow'

/** The `tz` query value if the runtime knows that zone, otherwise Moscow. */
export const resolveExportTimeZone = (raw: string | null): string => {
  if (!raw) return FALLBACK_TIME_ZONE
  try {
    new Intl.DateTimeFormat('ru-RU', { timeZone: raw })
    return raw
  } catch {
    return FALLBACK_TIME_ZONE
  }
}

/** «25.12.2026, 13:30» in `timeZone`; an empty cell for a missing date. */
export const formatExportDateTime = (date: Date | null | undefined, timeZone: string): string =>
  date
    ? date.toLocaleString('ru-RU', {
        day: '2-digit', month: '2-digit', year: 'numeric',
        hour: '2-digit', minute: '2-digit',
        timeZone,
      })
    : ''
