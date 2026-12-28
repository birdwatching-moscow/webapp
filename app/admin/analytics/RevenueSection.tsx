import { formatKopecksShort } from '@/utils/formatMoney'
import type { AnalyticsData, Granularity, WalkRevenueRow } from '@/types/analytics'
import { AnalyticsSection } from './AnalyticsSection'
import { BucketTable } from './BucketTable'
import { RowLimitNote } from './RowLimitNote'
import { StatList } from './StatList'
import styles from './analytics.module.css'

const STATUS_SUFFIX: Partial<Record<WalkRevenueRow['status'], string>> = {
  CANCELLED: ' (отменена)',
  DELETED: ' (удалена)',
}

interface Props {
  revenue: AnalyticsData['revenue']
  walkRevenue: AnalyticsData['walkRevenue']
  granularity: Granularity
}

export const RevenueSection = ({ revenue, walkRevenue, granularity }: Props) => (
  <AnalyticsSection id="revenue" title="Выручка" isEmpty={revenue.orderCount === 0}>
    <StatList items={[
      { label: 'Всего', value: formatKopecksShort(revenue.totalKopecks) },
      { label: 'Оплаченных заказов', value: revenue.orderCount },
    ]} />
    {revenue.needsReview.count > 0 && (
      <p className={styles.warning}>
        {`Требуют проверки: ${revenue.needsReview.count} на ${formatKopecksShort(revenue.needsReview.kopecks)}`}
      </p>
    )}
    {revenue.missingPaidAt > 0 && (
      <p className={styles.note}>{`Оплаченных заказов без даты оплаты (не вошли в выручку): ${revenue.missingPaidAt}`}</p>
    )}
    <p className={styles.note}>
      Здесь только продажи прогулок: экспедиции и BirdID через сайт не продаются, их заявки — в блоке «Заявки по типам».
    </p>

    <h3 className={styles.subTitle}>По периодам</h3>
    <BucketTable rows={revenue.byBucket} granularity={granularity} valueLabel="Выручка" kind="money" />

    <h3 className={styles.subTitle}>По прогулкам</h3>
    <div className={styles.tableWrapper}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">Прогулка</th>
            <th scope="col" className={styles.num}>Билетов</th>
            <th scope="col" className={styles.num}>Выручка</th>
          </tr>
        </thead>
        <tbody>
          {walkRevenue.rows.map(r => (
            <tr key={r.walkId}>
              <td>
                <span>{r.title}</span>
                {STATUS_SUFFIX[r.status] && <span className={styles.muted}>{STATUS_SUFFIX[r.status]}</span>}
              </td>
              <td className={styles.num}>{r.units}</td>
              <td className={styles.num}>{formatKopecksShort(r.kopecks)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    <RowLimitNote shown={walkRevenue.rows.length} total={walkRevenue.total} />
  </AnalyticsSection>
)
