import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { parseOrderQuery } from '@/lib/admin/orderLookup'
import { ROUTES } from '@/utils/routes'
import { AdminTableSkeleton } from '@/components/admin/skeleton/AdminTableSkeleton'
import { firstParam, listKey, type RawParams } from '../_shared/listUtils'
import { OpenIssuesSection } from './OpenIssuesSection'
import { OrderRefSection } from './OrderRefSection'
import s from '../walks/walks.module.css'
import styles from './orders.module.css'

const NOT_FOUND_TEXT = 'Заказ не найден'

const orderHref = (id: string) => `${ROUTES.admin.orders}/${id}`

/**
 * Shell: the search form renders immediately. A full order id is looked up here (it ends in a redirect,
 * which must happen before streaming starts); BW-code matches and the open-issues list stream in Suspense.
 */
export default async function AdminOrdersPage({ searchParams }: { searchParams: Promise<RawParams> }) {
  const params = await searchParams
  const q = firstParam(params.q)
  const query = parseOrderQuery(q)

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
    result = (
      <Suspense key={listKey(params)} fallback={<AdminTableSkeleton />}>
        <OrderRefSection suffix={query.suffix} />
      </Suspense>
    )
  }

  return (
    <div className={s.page}>
      <h1 className={s.title}>Покупки</h1>
      <p className={`${s.muted} ${styles.pageHint}`}>
        Здесь — поиск заказа и заказы с проблемой оплаты.
        Все покупки события — на его странице, во вкладке «Покупки».
      </p>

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

      {/* The review list only on the plain page, not while searching */}
      {query.kind === 'empty' && (
        <Suspense fallback={<AdminTableSkeleton />}>
          <OpenIssuesSection />
        </Suspense>
      )}
    </div>
  )
}
