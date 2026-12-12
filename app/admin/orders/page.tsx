import Link from 'next/link'
import { redirect } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { MAX_REF_MATCHES, parseOrderQuery } from '@/lib/admin/orderLookup'
import { effectiveOrderStatus } from '@/lib/admin/userPurchases'
import { ORDER_STATUS_LABELS } from '@/lib/orderStatus'
import { formatKopecksShort } from '@/utils/formatMoney'
import { ROUTES } from '@/utils/routes'
import { LocalDateTime } from '../users/LocalDateTime'
import s from '../walks/walks.module.css'
import users from '../users/users.module.css'
import styles from './orders.module.css'
import { OpenIssuesTable, findOpenIssues } from './OpenIssuesTable'

const NOT_FOUND_TEXT = 'Заказ не найден'

const orderHref = (id: string) => `${ROUTES.admin.orders}/${id}`

/** Orders whose id ends with the 4 hex chars of a BW code, newest first (one extra to detect «more»). */
const findByReference = (suffix: string) =>
  prisma.order.findMany({
    where: { id: { endsWith: suffix } },
    orderBy: { createdAt: 'desc' },
    take: MAX_REF_MATCHES + 1,
    select: {
      id: true,
      createdAt: true,
      status: true,
      expiresAt: true,
      totalKopecks: true,
      user: { select: { email: true } },
    },
  })

type Matches = Awaited<ReturnType<typeof findByReference>>

const MatchesTable = ({ matches }: { matches: Matches }) => {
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

export default async function AdminOrdersPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams
  const query = parseOrderQuery(q)
  // The review list only on the plain page, not while searching
  const openIssues = query.kind === 'empty' ? await findOpenIssues() : null

  let result: React.ReactNode = (
    <p className={s.muted}>
      Вставьте номер заказа из письма-алерта или код обращения покупателя (BW-XXXX).
    </p>
  )

  if (query.kind === 'invalid') {
    result = <p className={styles.error}>Не похоже на номер заказа или код BW-XXXX. Проверьте, что вставили его целиком.</p>
  } else if (query.kind === 'id') {
    const order = await prisma.order.findUnique({ where: { id: query.id }, select: { id: true } })
    if (order) redirect(orderHref(order.id))
    result = <p className={s.empty}>{NOT_FOUND_TEXT}</p>
  } else if (query.kind === 'ref') {
    const matches = await findByReference(query.suffix)
    result = matches.length === 0 ? <p className={s.empty}>{NOT_FOUND_TEXT}</p> : <MatchesTable matches={matches} />
  }

  return (
    <div className={s.page}>
      <h1 className={s.title}>Заказы</h1>

      <form action={ROUTES.admin.orders} method="get" className={styles.searchForm}>
        <label htmlFor="order-query" className={s.filterLabel}>Номер заказа или код BW-XXXX</label>
        <div className={styles.searchRow}>
          <input
            id="order-query"
            name="q"
            type="text"
            defaultValue={q ?? ''}
            autoComplete="off"
            spellCheck={false}
            className={`${s.filterInput} ${styles.searchInput}`}
          />
          <button type="submit" className={`${s.exportBtn} ${styles.searchButton}`}>Найти</button>
        </div>
      </form>

      {result}

      {openIssues && <OpenIssuesTable orders={openIssues} />}
    </div>
  )
}
