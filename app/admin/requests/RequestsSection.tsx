import { prisma } from '@/lib/prisma'
import { ROUTES } from '@/utils/routes'
import { AdminPagination } from '@/components/admin/AdminPagination'
import { fetchClampedPage, type RawParams } from '../_shared/listUtils'
import { parseRequestsParams, buildRequestsWhere, requestsHref } from './_params'
import { RequestsTable } from './RequestsTable'
import styles from './requests.module.css'

const PAGE_SIZE = 25

function plural(n: number) {
  if (n % 100 >= 11 && n % 100 <= 14) return 'заявок'
  const r = n % 10
  if (r === 1) return 'заявка'
  if (r >= 2 && r <= 4) return 'заявки'
  return 'заявок'
}

/** The requests table, count line and pagination — streamed inside the page's keyed Suspense. */
export const RequestsSection = async ({ params }: { params: RawParams }) => {
  const filters = parseRequestsParams(params)
  const where = buildRequestsWhere(filters)

  const { rows: requests, total, page, totalPages, from, to } = await fetchClampedPage({
    rawPage: params.page,
    pageSize: PAGE_SIZE,
    count: () => prisma.request.count({ where }),
    fetchRows: (skip, take) => prisma.request.findMany({
      where,
      select: {
        id: true, type: true, name: true, email: true, status: true, createdAt: true,
        expedition: { select: { title: true } },
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take,
    }),
  })

  if (requests.length === 0) return <p className={styles.empty}>Нет заявок</p>

  const rows = requests.map(r => ({
    id:              r.id,
    name:            r.name,
    email:           r.email,
    type:            r.type,
    expeditionTitle: r.expedition?.title ?? null,
    status:          r.status,
    createdAt:       r.createdAt.toLocaleString('ru-RU', {
      day: 'numeric', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
      timeZone: 'Europe/Moscow',
    }).replace(' г.', ''),
  }))

  return (
    <>
      <RequestsTable requests={rows} />

      <p className={styles.countLine}>
        {filters.hasFilters ? `Показано ${from}–${to} из ${total}` : `Всего ${total}`}{' '}
        {plural(total)}
      </p>

      <AdminPagination
        page={page}
        totalPages={totalPages}
        total={total}
        from={from}
        to={to}
        buildHref={p => requestsHref(ROUTES.admin.requests, filters, p)}
      />
    </>
  )
}
