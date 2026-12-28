import Link from 'next/link'
import { MAX_REF_MATCHES } from '@/lib/admin/orderLookup'
import { effectiveOrderStatus } from '@/lib/admin/userPurchases'
import { ORDER_STATUS_LABELS } from '@/lib/orderStatus'
import { formatKopecksShort } from '@/utils/formatMoney'
import { ROUTES } from '@/utils/routes'
import { LocalDateTime } from '../users/LocalDateTime'
import type { RefMatch } from './OrderRefSection'
import s from '../walks/walks.module.css'
import users from '../users/users.module.css'
import styles from './orders.module.css'

const orderHref = (id: string) => `${ROUTES.admin.orders}/${id}`

/** Orders matching a BW code; at most MAX_REF_MATCHES rows, with a note when there are more. */
export const OrderMatchesTable = ({ matches }: { matches: RefMatch[] }) => {
  const now = new Date()
  return (
    <>
      <div className={s.tableWrapper}>
        <table className={s.table}>
          <thead>
            <tr>
              <th>Заказ</th>
              <th>Дата</th>
              <th>Покупатель</th>
              <th>Сумма</th>
              <th>Статус</th>
            </tr>
          </thead>
          <tbody>
            {matches.slice(0, MAX_REF_MATCHES).map(order => {
              const status = effectiveOrderStatus(order.status, order.expiresAt, now)
              return (
                <tr key={order.id}>
                  <td className={styles.idCell}>
                    <Link href={orderHref(order.id)} className={s.nameLink}>{order.id}</Link>
                  </td>
                  <td><LocalDateTime iso={order.createdAt.toISOString()} /></td>
                  <td className={users.emailCell}>{order.user.email}</td>
                  <td className={users.totalCell}>{formatKopecksShort(order.totalKopecks)}</td>
                  <td>
                    <span className={`${s.badge} ${users[`order${status}`]}`}>{ORDER_STATUS_LABELS[status]}</span>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {matches.length > MAX_REF_MATCHES && (
        <p className={s.muted}>
          Показаны последние {MAX_REF_MATCHES} заказов с этим кодом. Если нужного нет — найдите его по полному номеру.
        </p>
      )}
    </>
  )
}
