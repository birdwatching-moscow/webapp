import Link from 'next/link'
import { Suspense } from 'react'
import { AdminTableSkeleton } from '@/components/admin/skeleton/AdminTableSkeleton'
import { isSearchable, parseUsersTab } from '@/lib/admin/usersWhere'
import { firstParam, listKey, type RawParams } from '../_shared/listUtils'
import { UsersFilters } from './UsersFilters'
import { ExportButton } from '../walks/ExportButton'
import { USERS_TABS, usersHref, usersExportHref } from './_tabs'
import { UsersSection } from './UsersSection'
import s from '../walks/walks.module.css'

/**
 * Shell: header, tabs and search render immediately; the table (and the viewer's session it needs)
 * streams in a Suspense keyed by the URL params, so every tab/search/page change re-shows the skeleton.
 */
export default async function UsersPage({ searchParams }: { searchParams: Promise<RawParams> }) {
  const params = await searchParams
  const activeTab = parseUsersTab(firstParam(params.tab))
  const searchable = isSearchable(activeTab)
  const q = searchable ? (firstParam(params.q) ?? '').trim() : ''

  return (
    <div className={s.page}>
      <div className={s.header}>
        <h1 className={s.title}>Пользователи</h1>
      </div>

      <nav className={s.tabs} aria-label="Фильтр пользователей">
        {USERS_TABS.map(t => (
          <Link
            key={t.id}
            href={usersHref(t.id, q)}
            className={[s.tab, activeTab === t.id ? s.tabActive : ''].filter(Boolean).join(' ')}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {searchable && <UsersFilters initialQ={q} tab={activeTab} />}

      {activeTab === 'all' && (
        <div className={s.allTabActions}>
          <ExportButton href={usersExportHref(activeTab, q)} className={s.exportBtn} />
        </div>
      )}

      <Suspense key={listKey(params)} fallback={<AdminTableSkeleton />}>
        <UsersSection params={params} />
      </Suspense>
    </div>
  )
}
