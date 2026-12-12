import { SkeletonStatus } from './SkeletonStatus'
import styles from './skeleton.module.css'

/**
 * Neutral route-level placeholder (title bar + one block). Used by every admin `loading.tsx`,
 * which also covers `[id]` and `new` child routes — so it must not look like a table.
 */
export const AdminPageSkeleton = () => (
  <div className={styles.page} aria-busy="true">
    <SkeletonStatus />
    <div className={`${styles.block} ${styles.title}`} aria-hidden="true" />
    <div className={`${styles.block} ${styles.content}`} aria-hidden="true" />
  </div>
)
