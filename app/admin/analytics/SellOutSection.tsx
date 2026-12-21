import { NO_VALUE, formatDays, formatPercent } from '@/lib/admin/analytics/format'
import { formatMoscowDayMonth, formatMoscowTime } from '@/lib/moscowTime'
import type { SellOutResult, SellOutRow } from '@/types/analytics'
import { AnalyticsSection } from './AnalyticsSection'
import { RowLimitNote } from './RowLimitNote'
import { StatList } from './StatList'
import styles from './analytics.module.css'

const NOT_REACHED_NOTE = '«—» в столбцах «Продано за…» — срок ещё не наступил'

const soldOutLabel = (r: SellOutRow): string => {
  if (!r.soldOut) return 'Не раскуплена'
  if (r.daysBeforeStart === null) return NO_VALUE
  return r.daysBeforeStart === 0 ? 'В день прогулки' : `за ${r.daysBeforeStart} дн.`
}

/** A share is pending (not «—» for capacity 0) when the walk has seats but the mark's day has not passed. */
const hasPendingMark = (rows: SellOutRow[]) =>
  rows.some(r => r.capacity > 0 && (r.shareAt7 === null || r.shareAt1 === null))

export const SellOutSection = ({ sellOut: s }: { sellOut: SellOutResult }) => (
  <AnalyticsSection id="sellOut" title="Как быстро раскупают" isEmpty={s.total === 0}>
    <StatList
      items={[
        { label: 'Раскуплено полностью', value: `${s.soldOutCount} из ${s.total}` },
        { label: 'Медиана', value: formatDays(s.medianDays) },
      ]}
    />
    <div className={styles.tableWrapper}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">Прогулка</th>
            <th scope="col">Начало</th>
            <th scope="col">Раскуплена</th>
            <th scope="col" className={styles.num}>Продано за 7 дней до</th>
            <th scope="col" className={styles.num}>Продано за 1 день до</th>
          </tr>
        </thead>
        <tbody>
          {s.rows.map(r => {
            const startsAt = new Date(r.startsAt)
            return (
              <tr key={r.walkId}>
                <td>{r.title}</td>
                <td className={styles.nowrap}>{`${formatMoscowDayMonth(startsAt)}, ${formatMoscowTime(startsAt)}`}</td>
                <td className={styles.nowrap}>{soldOutLabel(r)}</td>
                <td className={styles.num}>{formatPercent(r.shareAt7)}</td>
                <td className={styles.num}>{formatPercent(r.shareAt1)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
    {hasPendingMark(s.rows) && <p className={styles.note}>{NOT_REACHED_NOTE}</p>}
    <RowLimitNote shown={s.rows.length} total={s.total} />
  </AnalyticsSection>
)
