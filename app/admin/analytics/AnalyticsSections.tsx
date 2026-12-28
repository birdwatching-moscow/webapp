import { getAnalytics } from '@/lib/admin/analytics/queries'
import type { AnalyticsRange } from '@/lib/admin/analytics/range'
import { RevenueSection } from './RevenueSection'
import { FillSection } from './FillSection'
import { SellOutSection } from './SellOutSection'
import { AbandonmentSection } from './AbandonmentSection'
import { TicketMixSection } from './TicketMixSection'
import { RepeatSection } from './RepeatSection'
import { LeadTimeSection } from './LeadTimeSection'
import { RequestsSection } from './RequestsSection'
import { SignupsSection } from './SignupsSection'
import { SourcesSection } from './SourcesSection'
import styles from './analytics.module.css'

interface Props {
  range: AnalyticsRange
  now: Date
}

/** The ten metric blocks; streamed inside the page's Suspense so the filter never waits for the queries. */
export const AnalyticsSections = async ({ range, now }: Props) => {
  const data = await getAnalytics(range, now)

  return (
    <div className={styles.grid}>
      <RevenueSection revenue={data.revenue} walkRevenue={data.walkRevenue} granularity={range.granularity} />
      <FillSection fill={data.fill} />
      <SellOutSection sellOut={data.sellOut} />
      <AbandonmentSection abandonment={data.abandonment} />
      <TicketMixSection ticketMix={data.ticketMix} />
      <RepeatSection repeat={data.repeat} />
      <LeadTimeSection leadTime={data.leadTime} />
      <RequestsSection requests={data.requests} />
      <SignupsSection signups={data.signups} granularity={range.granularity} />
      <SourcesSection sources={data.sources} />
    </div>
  )
}
