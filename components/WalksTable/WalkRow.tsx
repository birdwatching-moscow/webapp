import Link from 'next/link'
import { formatWalkDate } from '@/utils/formatWalkDate'
import { formatTicketsLabel } from '@/utils/formatTicketsLabel'
import { formatKopecksShort } from '@/utils/formatMoney'
import { ROUTES } from '@/utils/routes'
import type { WalkTableRow } from '@/lib/walks'
import styles from './WalksTable.module.css'

interface WalkRowProps {
  walk: WalkTableRow
  className?: string
}

export const WalkRow = ({ walk, className }: WalkRowProps) => {
  const available = Math.max(0, walk.capacity - walk.ticketsSold)
  const priceLabel = walk.ticketTypeCount > 1
    ? `от ${formatKopecksShort(walk.minPriceKopecks)}`
    : formatKopecksShort(walk.priceKopecks)

  return (
    <Link
      href={ROUTES.walk(walk.slug)}
      className={`${styles.row}${className ? ` ${className}` : ''}`}
      aria-label={walk.title}
    >
      <span className={`text-body ${styles.colDate} ${styles.dateText}`}>{formatWalkDate(walk.startsAt, walk.endsAt)}</span>
      <span className={`text-body ${styles.colTitle}`}>{walk.title}</span>
      <span className={`text-body ${styles.colPrice}`}>{priceLabel}</span>
      <span className={`text-body ${styles.colTickets}`}>{formatTicketsLabel(available)}</span>
      <span className={styles.arrow} aria-hidden="true">→</span>
    </Link>
  )
}
