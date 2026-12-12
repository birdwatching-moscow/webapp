import type { Prisma } from '@/generated/prisma/client'
import { prisma } from '@/lib/prisma'
import { ROUTES } from '@/utils/routes'
import { buildExpeditionsWhere } from '@/lib/admin/expeditionsWhere'
import { AdminPagination } from '@/components/admin/AdminPagination'
import {
  getStatusInfo, parseEventListParams, eventListHref, eventTabWhere, fetchClampedPage,
  type EventTab, type RawParams,
} from '../_shared/listUtils'
import { WalksTable, type WalkRow } from '../walks/WalksTable'
import styles from '../walks/walks.module.css'

const PAGE_SIZE = 20

const EMPTY_LABEL: Record<EventTab, string> = {
  active: 'Нет предстоящих экспедиций',
  draft:  'Нет черновиков',
  all:    'Нет экспедиций',
}

const pluralExpeditions = (n: number) => (n === 1 ? 'экспедиция' : n >= 2 && n <= 4 ? 'экспедиции' : 'экспедиций')

/** The expeditions table, count line and pagination — streamed inside the page's keyed Suspense. */
export const ExpeditionsSection = async ({ params }: { params: RawParams }) => {
  const { tab, filters, hasFilters } = parseEventListParams(params)
  const now = new Date()

  const where: Prisma.ExpeditionWhereInput = tab === 'all'
    ? buildExpeditionsWhere({
        q: filters.q, fromStr: filters.from, toStr: filters.to,
        statuses: filters.statuses, guides: filters.guides, now,
      })
    : eventTabWhere(tab, now)
  const orderBy = { startsAt: tab === 'all' ? 'desc' : 'asc' } as const

  const { rows: expeditions, total, page, totalPages, from, to } = await fetchClampedPage({
    rawPage: params.page,
    pageSize: PAGE_SIZE,
    count: () => prisma.expedition.count({ where }),
    fetchRows: (skip, take) => prisma.expedition.findMany({
      where,
      select: {
        id:         true,
        title:      true,
        startsAt:   true,
        endsAt:     true,
        totalSpots: true,
        spotsLeft:  true,
        status:     true,
        createdBy:  true,
        updatedAt:  true,
        updatedBy:  true,
        guides:     { select: { name: true } },
      },
      orderBy,
      skip,
      take,
    }),
  })

  if (expeditions.length === 0) return <p className={styles.empty}>{EMPTY_LABEL[tab]}</p>

  const rows: WalkRow[] = expeditions.map(e => {
    const statusInfo = getStatusInfo(e.status)
    return {
      id:            e.id,
      title:         e.title,
      dateStr:       e.startsAt.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' }).replace(' г.', ''),
      timeStr:       e.startsAt.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }),
      endsAtTimeStr: e.endsAt ? e.endsAt.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) : null,
      guideName:     e.guides.map(g => g.name).join(', '),
      ticketCount:   e.totalSpots - e.spotsLeft,
      capacity:      e.totalSpots,
      statusLabel:   statusInfo.label,
      statusCls:     statusInfo.cls,
      createdBy:     e.createdBy,
      updatedAt:     e.updatedAt.toISOString(),
      updatedBy:     e.updatedBy,
    }
  })

  return (
    <>
      <WalksTable rows={rows} showStatus={tab === 'all'} basePath={ROUTES.admin.expeditions} fromTab={tab} />

      {tab === 'all' && (
        <p className={styles.countLine}>
          {hasFilters ? `Показано ${expeditions.length} из ${total}` : `Всего ${total}`}{' '}
          {pluralExpeditions(total)}
        </p>
      )}

      <AdminPagination
        page={page}
        totalPages={totalPages}
        total={total}
        from={from}
        to={to}
        buildHref={p => eventListHref(ROUTES.admin.expeditions, tab, filters, p)}
      />
    </>
  )
}
