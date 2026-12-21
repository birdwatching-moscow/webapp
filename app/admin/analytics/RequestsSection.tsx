import type { RequestsResult } from '@/types/analytics'
import { TYPE_LABELS } from '../requests/_constants'
import { AnalyticsSection } from './AnalyticsSection'
import { StatList } from './StatList'
import styles from './analytics.module.css'

export const RequestsSection = ({ requests: r }: { requests: RequestsResult }) => (
  <AnalyticsSection id="requests" title="Заявки по типам" isEmpty={r.total === 0}>
    <StatList items={[{ label: 'Всего заявок', value: r.total }]} />
    <div className={styles.tableWrapper}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">Тип</th>
            <th scope="col" className={styles.num}>Заявок</th>
          </tr>
        </thead>
        <tbody>
          {r.byType.map(t => (
            <tr key={t.type}>
              <td>{TYPE_LABELS[t.type]}</td>
              <td className={styles.num}>{t.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </AnalyticsSection>
)
