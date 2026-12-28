import { formatDays } from '@/lib/admin/analytics/format'
import type { LeadTimeBucketKey, LeadTimeResult } from '@/types/analytics'
import { AnalyticsSection } from './AnalyticsSection'
import { StatList } from './StatList'
import styles from './analytics.module.css'

const BUCKET_LABELS: Record<LeadTimeBucketKey, string> = {
  '0': 'В день прогулки',
  '1-3': '1–3 дня',
  '4-7': '4–7 дней',
  '8-14': '8–14 дней',
  '15+': '15 дней и больше',
}

export const LeadTimeSection = ({ leadTime: l }: { leadTime: LeadTimeResult }) => {
  const total = l.buckets.reduce((sum, b) => sum + b.count, 0)
  return (
    <AnalyticsSection id="leadTime" title="За сколько дней покупают" isEmpty={total === 0}>
      <StatList items={[{ label: 'Медиана', value: formatDays(l.medianDays) }]} />
      <div className={styles.tableWrapper}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">До прогулки</th>
              <th scope="col" className={styles.num}>Покупок</th>
            </tr>
          </thead>
          <tbody>
            {l.buckets.map(b => (
              <tr key={b.key}>
                <td>{BUCKET_LABELS[b.key]}</td>
                <td className={styles.num}>{b.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {l.paidAfterStart > 0 && (
        <p className={styles.note}>{`Оплачено уже после начала прогулки: ${l.paidAfterStart}`}</p>
      )}
    </AnalyticsSection>
  )
}
