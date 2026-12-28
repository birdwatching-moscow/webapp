import Link from 'next/link'
import { getPageSlots } from '@/app/admin/_shared/listUtils'
import { AdminPaginationEdge } from './AdminPaginationEdge'
import styles from './AdminPagination.module.css'

const PREV_LABEL = 'Предыдущая страница'
const NEXT_LABEL = 'Следующая страница'

interface Props {
  page: number
  totalPages: number
  total: number
  from: number
  to: number
  buildHref: (page: number) => string
}

const cx = (...classes: (string | false)[]) => classes.filter(Boolean).join(' ')

export const AdminPagination = ({ page, totalPages, total, from, to, buildHref }: Props) => {
  if (totalPages <= 1) return null

  return (
    <div className={styles.paginationBar}>
      <span className={styles.paginationInfo}>
        {from}–{to} из {total}
      </span>
      <div className={styles.paginationPages}>
        <AdminPaginationEdge label={PREV_LABEL} symbol="←" href={page > 1 ? buildHref(page - 1) : null} />

        {getPageSlots(page, totalPages).map((slot, i) =>
          slot === null ? (
            <span key={`ellipsis-${i}`} className={styles.pageEllipsis}>…</span>
          ) : (
            <Link
              key={slot}
              href={buildHref(slot)}
              className={cx(styles.pageBtn, slot === page && styles.pageBtnActive)}
              aria-label={`Страница ${slot}`}
              aria-current={slot === page ? 'page' : undefined}
            >
              {slot}
            </Link>
          ),
        )}

        <AdminPaginationEdge label={NEXT_LABEL} symbol="→" href={page < totalPages ? buildHref(page + 1) : null} />
      </div>
    </div>
  )
}
