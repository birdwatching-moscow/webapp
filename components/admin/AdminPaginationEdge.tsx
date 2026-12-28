import Link from 'next/link'
import styles from './AdminPagination.module.css'

interface Props {
  label: string
  symbol: string
  /** `null` at the edge of the range: rendered as a disabled non-link. */
  href: string | null
}

/** Prev/next control of `AdminPagination`. */
export const AdminPaginationEdge = ({ label, symbol, href }: Props) =>
  href === null ? (
    <span className={`${styles.pageBtn} ${styles.pageBtnDisabled}`} aria-label={label} aria-disabled="true">
      {symbol}
    </span>
  ) : (
    <Link href={href} className={styles.pageBtn} aria-label={label}>
      {symbol}
    </Link>
  )
