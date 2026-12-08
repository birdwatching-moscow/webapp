import { MOS_TZ } from '@/lib/constants'

export function formatDayMonth(date: Date): string {
  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', timeZone: MOS_TZ })
}

export function formatWalkDateShort(startsAt: Date, endsAt: Date | null): string {
  const date = startsAt.toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'long',
    timeZone: MOS_TZ,
  })
  const startTime = startsAt.toLocaleTimeString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: MOS_TZ,
  })

  if (!endsAt) return `${date} · ${startTime}`

  const endTime = endsAt.toLocaleTimeString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: MOS_TZ,
  })
  return `${date} · ${startTime}–${endTime}`
}

export function formatTicketDateTime(startsAt: Date, endsAt: Date | null): string {
  const dayMonth = startsAt.toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'long',
    timeZone: MOS_TZ,
  })
  const year = new Intl.DateTimeFormat('en', { year: 'numeric', timeZone: MOS_TZ }).format(startsAt)
  const startTime = startsAt.toLocaleTimeString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: MOS_TZ,
  })

  if (!endsAt) return `${dayMonth} ${year}, ${startTime}`

  const endTime = endsAt.toLocaleTimeString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: MOS_TZ,
  })
  return `${dayMonth} ${year}, ${startTime} – ${endTime}`
}

export function formatWalkDate(startsAt: Date, endsAt: Date | null): string {
  const date = startsAt.toLocaleDateString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: MOS_TZ,
  })
  const startTime = startsAt.toLocaleTimeString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: MOS_TZ,
  })

  if (!endsAt) return `${date} · ${startTime}`

  const endTime = endsAt.toLocaleTimeString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: MOS_TZ,
  })
  return `${date} · ${startTime}–${endTime}`
}
