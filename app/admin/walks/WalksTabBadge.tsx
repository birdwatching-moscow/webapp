import { prisma } from '@/lib/prisma'
import { eventTabWhere, type BadgeTab } from '../_shared/listUtils'
import styles from './walks.module.css'

/** Count chip on a walks tab. Streams in its own Suspense boundary so it never blocks the table. */
export const WalksTabBadge = async ({ tab }: { tab: BadgeTab }) => {
  const count = await prisma.walk.count({ where: eventTabWhere(tab, new Date()) })
  return count > 0 ? <span className={styles.tabCount}>{count}</span> : null
}
