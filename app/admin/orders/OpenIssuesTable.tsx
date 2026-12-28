import Link from 'next/link'
import { describePaymentIssue, orderWalks } from '@/lib/admin/paymentIssueText'
import { prisma } from '@/lib/prisma'
import { effectiveOrderStatus } from '@/lib/admin/userPurchases'
import { OPEN_PAYMENT_ISSUE_WHERE } from '@/lib/admin/paymentIssue'
import { ORDER_STATUS_LABELS } from '@/lib/orderStatus'
import { formatKopecksShort } from '@/utils/formatMoney'
import { ROUTES } from '@/utils/routes'
import { LocalDateTime } from '../users/LocalDateTime'
import s from '../walks/walks.module.css'
import users from '../users/users.module.css'
import styles from './orders.module.css'

/** Shown on /admin/orders without a search; older ones are found by number. */
export const MAX_OPEN_ISSUES = 50

export const findOpenIssues = () =>
  prisma.order.findMany({
    where: OPEN_PAYMENT_ISSUE_WHERE,
    orderBy: { createdAt: 'desc' },
    take: MAX_OPEN_ISSUES + 1,
    select: {
      id: true,
      createdAt: true,
      status: true,
      expiresAt: true,
      totalKopecks: true,
      paymentIssue: true,
      user: { select: { email: true } },
      // Walk names for the Russian issue text (the stored text names walks by id)
      orderItems: { select: { walk: { select: { id: true, title: true } } } },
    },
  })

export type OpenIssue = Awaited<ReturnType<typeof findOpenIssues>>[number]

/** Orders whose payment issue nobody has marked resolved yet, newest first (loaded by the page). */
export const OpenIssuesTable = ({ orders }: { orders: OpenIssue[] }) => {
  const now = new Date()

  return (
    <section className={styles.searchForm} aria-labelledby="open-issues">
      <h2 id="open-issues" className={styles.sectionTitle}>Требуют проверки</h2>
      {orders.length === 0 ? (
        <p className={s.empty}>Заказов, требующих проверки, нет</p>
      ) : (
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
                  <th>Проблема</th>
                </tr>
              </thead>
              <tbody>
                {orders.slice(0, MAX_OPEN_ISSUES).map(order => {
                  const status = effectiveOrderStatus(order.status, order.expiresAt, now)
                  return (
                    <tr key={order.id}>
                      <td className={styles.idCell}>
                        <Link href={`${ROUTES.admin.orders}/${order.id}`} className={s.nameLink}>{order.id}</Link>
                      </td>
                      <td><LocalDateTime iso={order.createdAt.toISOString()} /></td>
                      <td className={users.emailCell}>{order.user.email}</td>
                      <td className={users.totalCell}>{formatKopecksShort(order.totalKopecks)}</td>
                      <td>
                        <span className={`${s.badge} ${users[`order${status}`]}`}>{ORDER_STATUS_LABELS[status]}</span>
                      </td>
                      <td className={styles.issueCell}>
                        {order.paymentIssue && describePaymentIssue(order.paymentIssue, orderWalks(order.orderItems))}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {orders.length > MAX_OPEN_ISSUES && (
            <p className={s.muted}>Показаны первые {MAX_OPEN_ISSUES} заказов. Остальные найдите по номеру.</p>
          )}
        </>
      )}
    </section>
  )
}
