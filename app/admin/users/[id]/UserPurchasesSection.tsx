import Link from 'next/link'
import { prisma } from '@/lib/prisma'
import { toPurchaseRow } from '@/lib/admin/userPurchases'
import { ROUTES } from '@/utils/routes'
import { AdminPagination } from '@/components/admin/AdminPagination'
import { fetchClampedPage, type RawParams } from '../../_shared/listUtils'
import { LocalDateTime } from '../LocalDateTime'
import s from '../../walks/walks.module.css'
import styles from '../users.module.css'

const PAGE_SIZE = 20

const pageHref = (userId: string, page: number) =>
  page > 1 ? `${ROUTES.admin.users}/${userId}?page=${page}` : `${ROUTES.admin.users}/${userId}`

/** A user's orders, 20 per page — streamed inside the page's keyed Suspense. */
export const UserPurchasesSection = async ({ userId, params }: { userId: string; params: RawParams }) => {
  const where = { userId }

  const { rows: orders, total, page, totalPages, from, to } = await fetchClampedPage({
    rawPage: params.page,
    pageSize: PAGE_SIZE,
    count: () => prisma.order.count({ where }),
    fetchRows: (skip, take) => prisma.order.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take,
      select: {
        id: true,
        createdAt: true,
        status: true,
        expiresAt: true,
        totalKopecks: true,
        paymentIssue: true,
        paymentIssueResolvedAt: true,
        paymentIssueResolution: true,
        orderItems: {
          select: {
            quantity: true,
            unitPriceKopecks: true,
            hasBinoculars: true,
            ticketTypeName: true,
            walk: { select: { id: true, title: true, startsAt: true } },
          },
        },
      },
    }),
  })

  if (orders.length === 0) return <p className={s.empty}>Покупок нет</p>

  const now = new Date()
  const rows = orders.map(o => toPurchaseRow(o, now))

  return (
    <>
      <div className={s.tableWrapper}>
        <table className={s.table}>
          <thead>
            <tr>
              <th>Дата</th>
              <th>Событие</th>
              <th>Билеты</th>
              <th>Сумма</th>
              <th>Статус</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(row => (
              <tr key={row.id}>
                <td>
                  <Link href={`${ROUTES.admin.orders}/${row.id}`} className={s.nameLink} title="Открыть заказ">
                    <LocalDateTime iso={row.createdAt} />
                  </Link>
                </td>
                <td className={styles.eventCell}>
                  {row.walks.map(w => (
                    <div key={w.id} className={styles.eventLine}>
                      <Link href={`${ROUTES.admin.walks}/${w.id}`} className={s.nameLink}>{w.title}</Link>
                      <span className={s.muted}><LocalDateTime iso={w.startsAt} /></span>
                    </div>
                  ))}
                </td>
                <td>
                  {row.ticketLines.map((line, i) => <div key={i}>{line}</div>)}
                </td>
                <td className={styles.totalCell}>{row.total}</td>
                <td>
                  <div className={styles.statusGroup}>
                    <span className={`${s.badge} ${styles[`order${row.status}`]}`}>{row.statusLabel}</span>
                    {row.paymentIssue && row.paymentIssueResolution === null && (
                      <>
                        <span className={`${s.badge} ${styles.statusBlocked}`} title={row.paymentIssue}>
                          Требует проверки
                        </span>
                        {/* Visible text too: the badge tooltip does not work on touch screens */}
                        <span className={styles.issueText}>{row.paymentIssue}</span>
                      </>
                    )}
                    {row.paymentIssue && row.paymentIssueResolution !== null && (
                      <>
                        <span className={`${s.badge} ${styles.orderEXPIRED}`} title={row.paymentIssueResolution}>
                          Проблема решена
                        </span>
                        <span className={styles.resolutionText}>{row.paymentIssueResolution}</span>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <AdminPagination
        page={page}
        totalPages={totalPages}
        total={total}
        from={from}
        to={to}
        buildHref={p => pageHref(userId, p)}
      />
    </>
  )
}
