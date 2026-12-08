'use client'

import { useBrowserTimeZone } from '@/hooks/useBrowserTimeZone'
import styles from '../walks/walks.module.css'

// Shown until the browser reports its zone; most admins are in Moscow anyway
const FALLBACK_TIME_ZONE = 'Europe/Moscow'

interface Props {
  iso: string
}

export const LocalDateTime = ({ iso }: Props) => {
  const timeZone = useBrowserTimeZone() ?? FALLBACK_TIME_ZONE
  const date = new Date(iso)

  return (
    <time dateTime={iso} className={styles.dateCell}>
      <span>
        {date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric', timeZone }).replace(' г.', '')}
      </span>
      <span className={styles.dateTime}>
        {date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone })}
      </span>
    </time>
  )
}
