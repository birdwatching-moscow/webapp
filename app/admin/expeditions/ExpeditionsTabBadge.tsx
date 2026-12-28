import { prisma } from '@/lib/prisma'
import { eventTabWhere, type BadgeTab } from '../_shared/listUtils'
import styles from '../walks/walks.module.css'

/** Count chip on an expeditions tab. Streams in its own Suspense boundary so it never blocks the table. */
export const ExpeditionsTabBadge = async ({ tab }: { tab: BadgeTab }) => {
  const count = await prisma.expedition.count({ where: eventTabWhere(tab, new Date()) })
  return count > 0 ? <span className={styles.tabCount}>{count}</span> : null
}
