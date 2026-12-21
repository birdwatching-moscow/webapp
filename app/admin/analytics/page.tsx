import { getAnalytics } from '@/lib/admin/analytics/queries'
import { parseAnalyticsParams, DEFAULT_RANGE_DAYS, MAX_RANGE_DAYS } from '@/lib/admin/analytics/range'
import type { RawParams } from '../_shared/listUtils'
import { AnalyticsFilter } from './AnalyticsFilter'
import { RevenueSection } from './RevenueSection'
import { FillSection } from './FillSection'
import { AbandonmentSection } from './AbandonmentSection'
import { TicketMixSection } from './TicketMixSection'
import { RepeatSection } from './RepeatSection'
import { LeadTimeSection } from './LeadTimeSection'
import { RequestsSection } from './RequestsSection'
import { SignupsSection } from './SignupsSection'
import styles from './analytics.module.css'

/** Access: the admin layout's guard (ADMIN and SUPERADMIN). Figures are computed per request. */
export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<RawParams> }) {
  const range = parseAnalyticsParams(await searchParams)
  const data = await getAnalytics(range)

  return (
    <div className={styles.page}>
      <h1 className={styles.title}>Аналитика</h1>
      <p className={styles.note}>
        Все цифры — по московскому времени, из данных сайта. В каждом блоке есть пояснение «Как считается».
      </p>

      <AnalyticsFilter range={range} />
      {range.allTime && <p className={styles.note}>Показано за всё время</p>}
      {range.adjusted && (
        <p className={styles.warning}>
          {`Период указан неверно (даты, их порядок, больше ${MAX_RANGE_DAYS} дней или шаг) — неверное заменено значением по умолчанию: последние ${DEFAULT_RANGE_DAYS} дней, по неделям.`}
        </p>
      )}

      <div className={styles.grid}>
        <RevenueSection revenue={data.revenue} walkRevenue={data.walkRevenue} granularity={range.granularity} />
        <FillSection fill={data.fill} />
        <AbandonmentSection abandonment={data.abandonment} />
        <TicketMixSection ticketMix={data.ticketMix} />
        <RepeatSection repeat={data.repeat} />
        <LeadTimeSection leadTime={data.leadTime} />
        <RequestsSection requests={data.requests} />
        <SignupsSection signups={data.signups} granularity={range.granularity} />
      </div>
    </div>
  )
}
