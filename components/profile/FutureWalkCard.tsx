import Link from 'next/link'
import { AspectRatioImage } from '@/components/ui/aspect-ratio-image/AspectRatioImage'
import type { FutureWalkRow } from '@/lib/walks'
import { formatWalkDateShort } from '@/utils/formatWalkDate'
import { coverAlt } from '@/utils/coverAlt'
import styles from './profile.module.css'

export const FutureWalkCard = ({ walk }: { walk: FutureWalkRow }) => (
  <Link href={`/tickets/${walk.ticketId}`} className={styles.futureCard}>
    <AspectRatioImage
      ratio="4-3"
      src={walk.coverPhotoUrl}
      alt={coverAlt(walk)}
      className={styles.futureCardImage}
    />
    <div className={styles.futureCardText}>
      <p className={styles.futureCardDate}>
        {formatWalkDateShort(walk.startsAt, walk.endsAt)}
      </p>
      <p className={styles.futureCardTitle}>{walk.title}</p>
      {walk.subtitle && (
        <p className={styles.futureCardSubtitle}>{walk.subtitle}</p>
      )}
    </div>
  </Link>
)
