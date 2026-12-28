import Link from 'next/link'
import { Suspense } from 'react'
import { prisma } from '@/lib/prisma'
import { SORT_ASC } from '@/lib/constants'
import { ROUTES } from '@/utils/routes'
import { Button } from '@/components/ui/buttons/Button'
import { AdminTableSkeleton } from '@/components/admin/skeleton/AdminTableSkeleton'
import { EVENT_TABS, parseEventListParams, eventListHref, listKey, type RawParams } from '../_shared/listUtils'
import { WalksFilters } from '../walks/WalksFilters'
import { ExpeditionsSection } from './ExpeditionsSection'
import { ExpeditionsTabBadge } from './ExpeditionsTabBadge'
import styles from '../walks/walks.module.css'

/**
 * Shell: header, tabs and filters render immediately; the table streams in a Suspense keyed by
 * the URL params (so every tab/filter/page change re-shows the skeleton) and the tab counts stream separately.
 */
export default async function ExpeditionsPage({ searchParams }: { searchParams: Promise<RawParams> }) {
  const params = await searchParams
  const { tab, filters } = parseEventListParams(params)
  // The guides filter exists only on the «all» tab.
  const guides = tab === 'all'
    ? await prisma.teamMember.findMany({ select: { id: true, name: true }, orderBy: SORT_ASC })
    : []

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>Экспедиции</h1>
        <Button as="a" href={ROUTES.admin.expeditionsNew} size="sm">
          + Добавить экспедицию
        </Button>
      </div>

      <nav className={styles.tabs} aria-label="Фильтр экспедиций">
        {EVENT_TABS.map(t => (
          <Link
            key={t.id}
            href={eventListHref(ROUTES.admin.expeditions, t.id)}
            className={[styles.tab, tab === t.id ? styles.tabActive : ''].filter(Boolean).join(' ')}
          >
            {t.label}
            {t.id !== 'all' && (
              <Suspense fallback={null}>
                <ExpeditionsTabBadge tab={t.id} />
              </Suspense>
            )}
          </Link>
        ))}
      </nav>

      {tab === 'all' && (
        <WalksFilters guides={guides} initial={filters} basePath={ROUTES.admin.expeditions} />
      )}

      <Suspense key={listKey(params)} fallback={<AdminTableSkeleton />}>
        <ExpeditionsSection params={params} />
      </Suspense>
    </div>
  )
}
