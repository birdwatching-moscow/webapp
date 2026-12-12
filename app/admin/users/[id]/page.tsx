import Link from 'next/link'
import { notFound } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { toPurchaseRow } from '@/lib/admin/userPurchases'
import { ROUTES } from '@/utils/routes'
import { LocalDateTime } from '../LocalDateTime'
import s from '../../walks/walks.module.css'
import styles from '../users.module.css'

export default async function UserPurchasesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params

  const user = await prisma.user.findFirst({
    where: { id, deletedAt: null },
    select: { id: true, email: true, name: true, role: true, blockedAt: true, createdAt: true },
  })
  if (!user || user.role !== 'USER') notFound()

  const orders = await prisma.order.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: 'desc' },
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
  })

  const now = new Date()
  const rows = orders.map(o => toPurchaseRow(o, now))

  return (
    <div className={s.page}>
      <Link href={ROUTES.admin.users} className={styles.backLink}>← Пользователи</Link>

      <h1 className={s.title}>Пользователь</h1>

      <dl className={styles.infoCard}>
        <div className={styles.infoField}>
          <dt className={s.filterLabel}>Имя</dt>
          <dd className={styles.infoValue}>{user.name}</dd>
        </div>
        <div className={styles.infoField}>
          <dt className={s.filterLabel}>Email</dt>
          <dd className={styles.infoValue}>{user.email}</dd>
        </div>
        <div className={styles.infoField}>
          <dt className={s.filterLabel}>Регистрация</dt>
          <dd className={styles.infoValue}><LocalDateTime iso={user.createdAt.toISOString()} /></dd>
        </div>
        <div className={styles.infoField}>
          <dt className={s.filterLabel}>Статус</dt>
          <dd>
            {user.blockedAt
              ? <span className={`${s.badge} ${styles.statusBlocked}`}>Заблокирован</span>
              : <span className={`${s.badge} ${styles.orderPAID}`}>Активен</span>}
          </dd>
        </div>
      </dl>

      <h2 className={styles.sectionTitle}>Покупки</h2>

      {rows.length === 0 ? (
        <p className={s.empty}>Покупок нет</p>
      ) : (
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
      )}
    </div>
  )
}
