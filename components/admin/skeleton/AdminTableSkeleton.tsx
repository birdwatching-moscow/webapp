import { SkeletonStatus } from './SkeletonStatus'
import styles from './skeleton.module.css'

const DEFAULT_ROWS = 8

interface Props {
  rows?: number
}

/** Placeholder for a streamed admin list section (the Suspense fallback around the table). */
export const AdminTableSkeleton = ({ rows = DEFAULT_ROWS }: Props) => (
  <div className={styles.table} aria-busy="true">
    <SkeletonStatus />
    <div className={`${styles.block} ${styles.tableHeader}`} aria-hidden="true" />
    {Array.from({ length: rows }, (_, i) => (
      <div key={i} className={`${styles.block} ${styles.row}`} aria-hidden="true" data-skeleton-row="" />
    ))}
  </div>
)
