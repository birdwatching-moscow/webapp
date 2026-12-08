import { MOS_TZ } from '@/lib/constants'
import { formatDayMonth } from '@/utils/formatWalkDate'

function year(d: Date): number {
  return new Date(d.toLocaleString('en-US', { timeZone: MOS_TZ })).getFullYear()
}

export function formatExpeditionDate(startsAt: Date, endsAt: Date | null): string {
  const startFull = formatDayMonth(startsAt)
  if (!endsAt) return `${startFull} ${year(startsAt)}`

  const endFull = formatDayMonth(endsAt)
  const endYear = year(endsAt)

  const sameMonth =
    startsAt.getFullYear() === endsAt.getFullYear() &&
    startsAt.getMonth() === endsAt.getMonth()

  if (sameMonth) {
    const startDay = startFull.split(' ')[0]
    return `${startDay}–${endFull} ${endYear}`
  }
  return `${startFull} – ${endFull} ${endYear}`
}
