import type { Prisma } from '@/generated/prisma/client'
import { prisma } from '@/lib/prisma'
import { MOS_TZ } from '@/lib/constants'
import { ROUTES } from '@/utils/routes'
import { buildWalksWhere } from '@/lib/admin/walksWhere'
import { AdminPagination } from '@/components/admin/AdminPagination'
import {
  getStatusInfo, parseEventListParams, eventListHref, eventTabWhere, fetchClampedPage,
  type EventTab, type RawParams,
} from '../_shared/listUtils'
import { WalksTable, type WalkRow } from './WalksTable'
import styles from './walks.module.css'

const PAGE_SIZE = 20
const DATE_FORMAT = { day: 'numeric', month: 'short', year: 'numeric', timeZone: MOS_TZ } as const
const TIME_FORMAT = { hour: '2-digit', minute: '2-digit', timeZone: MOS_TZ } as const

const EMPTY_LABEL: Record<EventTab, string> = {
  active: 'Нет предстоящих прогулок',
  draft:  'Нет черновиков',
  all:    'Нет прогулок',
}

const pluralWalks = (n: number) => (n === 1 ? 'прогулка' : n >= 2 && n <= 4 ? 'прогулки' : 'прогулок')

/** The walks table, count line and pagination — streamed inside the page's keyed Suspense. */
export const WalksSection = async ({ params }: { params: RawParams }) => {
  const { tab, filters, hasFilters } = parseEventListParams(params)
  const now = new Date()

  const where: Prisma.WalkWhereInput = tab === 'all'
    ? buildWalksWhere({
        q: filters.q, fromStr: filters.from, toStr: filters.to,
        statuses: filters.statuses, guides: filters.guides, now,
      })
    : eventTabWhere(tab, now)
  const orderBy = { startsAt: tab === 'all' ? 'desc' : 'asc' } as const

  const { rows: walks, total, page, totalPages, from, to } = await fetchClampedPage({
    rawPage: params.page,
    pageSize: PAGE_SIZE,
    count: () => prisma.walk.count({ where }),
    fetchRows: (skip, take) => prisma.walk.findMany({
      where,
      select: {
        id: true, title: true, startsAt: true, endsAt: true,
        status: true, capacity: true, createdBy: true,
        updatedAt: true, updatedBy: true,
        _count: { select: { tickets: true } },
        guide: { select: { name: true } },
      },
      orderBy,
      skip,
      take,
    }),
  })

  if (walks.length === 0) return <p className={styles.empty}>{EMPTY_LABEL[tab]}</p>

  const rows: WalkRow[] = walks.map(w => {
    const statusInfo = getStatusInfo(w.status)
    return {
      id:            w.id,
      title:         w.title,
      dateStr:       w.startsAt.toLocaleDateString('ru-RU', DATE_FORMAT).replace(' г.', ''),
      timeStr:       w.startsAt.toLocaleTimeString('ru-RU', TIME_FORMAT),
      endsAtTimeStr: w.endsAt ? w.endsAt.toLocaleTimeString('ru-RU', TIME_FORMAT) : null,
      guideName:     w.guide?.name ?? '—',
      ticketCount:   w._count.tickets,
      capacity:      w.capacity,
      statusLabel:   statusInfo.label,
      statusCls:     statusInfo.cls,
      createdBy:     w.createdBy,
      updatedAt:     w.updatedAt.toISOString(),
      updatedBy:     w.updatedBy,
    }
  })

  return (
    <>
      <WalksTable rows={rows} showStatus={tab === 'all'} fromTab={tab} />

      {tab === 'all' && (
        <p className={styles.countLine}>
          {hasFilters ? `Показано ${walks.length} из ${total}` : `Всего ${total}`}{' '}
          {pluralWalks(total)}
        </p>
      )}

      <AdminPagination
        page={page}
        totalPages={totalPages}
        total={total}
        from={from}
        to={to}
        buildHref={p => eventListHref(ROUTES.admin.walks, tab, filters, p)}
      />
    </>
  )
}
