import { Suspense } from 'react'
import { parseAnalyticsParams, moscowToday, DEFAULT_RANGE_DAYS, MAX_RANGE_DAYS } from '@/lib/admin/analytics/range'
import { listKey, type RawParams } from '../_shared/listUtils'
import { AnalyticsFilter } from './AnalyticsFilter'
import { AnalyticsLoading } from './AnalyticsLoading'
import { AnalyticsSections } from './AnalyticsSections'
import styles from './analytics.module.css'

/**
 * Access: the admin layout's guard (ADMIN and SUPERADMIN). Figures are computed per request.
 * Shell: the filter renders at once; the figures stream in a Suspense keyed by the params, because a
 * search-params-only navigation would otherwise keep the old figures on screen with no loading sign.
 */
export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<RawParams> }) {
  const params = await searchParams
  const now = new Date()
  const range = parseAnalyticsParams(params, now)

  return (
    <div className={styles.page}>
      <h1 className={styles.title}>Аналитика</h1>
      <p className={styles.note}>
        Все цифры — по московскому времени, из данных сайта. В каждом блоке есть пояснение «Как считается».
      </p>

      <AnalyticsFilter range={range} today={moscowToday(now)} />
      {range.adjusted && (
        <p className={styles.warning}>
          {`Период указан неверно (даты, их порядок, больше ${MAX_RANGE_DAYS} дней или шаг) — неверное заменено значением по умолчанию: последние ${DEFAULT_RANGE_DAYS} дней, по неделям.`}
        </p>
      )}

      <Suspense key={listKey(params)} fallback={<AnalyticsLoading />}>
        <AnalyticsSections range={range} now={now} />
      </Suspense>
    </div>
  )
}
