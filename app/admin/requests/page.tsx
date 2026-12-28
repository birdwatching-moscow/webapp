import { Suspense } from 'react'
import { API_ROUTES } from '@/utils/routes'
import { AdminTableSkeleton } from '@/components/admin/skeleton/AdminTableSkeleton'
import { listKey, type RawParams } from '../_shared/listUtils'
import { ExportButton } from '../walks/ExportButton'
import { parseRequestsParams, requestsHref } from './_params'
import { RequestsFilters } from './RequestsFilters'
import { RequestsSection } from './RequestsSection'
import styles from './requests.module.css'

/**
 * Shell: header and filters render immediately; the table streams in a Suspense keyed by the URL params,
 * so every filter/page change re-shows the skeleton.
 */
export default async function RequestsPage({ searchParams }: { searchParams: Promise<RawParams> }) {
  const params = await searchParams
  const filters = parseRequestsParams(params)

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>Заявки</h1>
      </div>

      <div className={styles.toolbar}>
        <RequestsFilters initial={{ q: filters.q, statuses: filters.statuses, types: filters.types }} />
        <div className={styles.toolbarActions}>
          <ExportButton
            href={requestsHref(API_ROUTES.admin.requestsExport, filters)}
            className={styles.exportBtn}
          />
        </div>
      </div>

      <Suspense key={listKey(params)} fallback={<AdminTableSkeleton />}>
        <RequestsSection params={params} />
      </Suspense>
    </div>
  )
}
