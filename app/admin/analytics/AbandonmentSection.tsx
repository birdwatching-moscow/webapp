import { formatPercent } from '@/lib/admin/analytics/format'
import type { AbandonmentResult } from '@/types/analytics'
import { AnalyticsSection } from './AnalyticsSection'
import { StatList } from './StatList'
import styles from './analytics.module.css'

export const AbandonmentSection = ({ abandonment: a }: { abandonment: AbandonmentResult }) => (
  <AnalyticsSection id="abandonment" title="Незавершённые заказы" isEmpty={a.paid + a.notPaid + a.inProgress === 0}>
    <StatList items={[
      { label: 'Не оплачено', value: formatPercent(a.rate) },
      { label: 'Оплачено', value: a.paid },
      { label: 'Не оплачено, заказов', value: a.notPaid },
    ]} />
    {a.inProgress > 0 && <p className={styles.note}>{`в процессе: ${a.inProgress}`}</p>}
  </AnalyticsSection>
)
