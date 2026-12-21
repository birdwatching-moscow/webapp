import { formatPercent } from '@/lib/admin/analytics/format'
import { formatMoscowDayMonth, formatMoscowTime } from '@/lib/moscowTime'
import type { AnalyticsData } from '@/types/analytics'
import { AnalyticsSection } from './AnalyticsSection'
import { RowLimitNote } from './RowLimitNote'
import styles from './analytics.module.css'

export const FillSection = ({ fill }: { fill: AnalyticsData['fill'] }) => (
  <AnalyticsSection id="fill" title="Заполняемость прогулок" isEmpty={fill.rows.length === 0}>
    <div className={styles.tableWrapper}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">Прогулка</th>
            <th scope="col">Начало</th>
            <th scope="col" className={styles.num}>Продано / мест</th>
            <th scope="col" className={styles.num}>Заполнено</th>
          </tr>
        </thead>
        <tbody>
          {fill.rows.map(r => {
            const startsAt = new Date(r.startsAt)
            return (
              <tr key={r.walkId}>
                <td>{r.title}</td>
                <td className={styles.nowrap}>{`${formatMoscowDayMonth(startsAt)}, ${formatMoscowTime(startsAt)}`}</td>
                <td className={styles.num}>{`${r.sold} / ${r.capacity}`}</td>
                <td className={styles.num}>
                  <span className={styles.meterCell}>
                    {r.rate !== null && (
                      <meter className={styles.meter} min={0} max={1} high={1} value={Math.min(r.rate, 1)} aria-hidden="true" />
                    )}
                    <span>{formatPercent(r.rate)}</span>
                  </span>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
    <RowLimitNote shown={fill.rows.length} total={fill.total} />
  </AnalyticsSection>
)
