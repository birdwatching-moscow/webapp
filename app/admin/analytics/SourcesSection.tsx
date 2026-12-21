import { formatConversion, formatDayLabel, formatPercent, NO_VALUE } from '@/lib/admin/analytics/format'
import { revenueShare } from '@/lib/admin/analytics/sources'
import { formatKopecksShort } from '@/utils/formatMoney'
import type { SourcesResult } from '@/types/analytics'
import { AnalyticsSection } from './AnalyticsSection'
import styles from './analytics.module.css'

const COLUMN_COUNT = 6

const visitorsText = (visitors: number | null) => (visitors === null ? NO_VALUE : String(visitors))

/**
 * «Откуда покупатели»: one table, one header row — channels first, then the top campaigns.
 * Every «Доля» is a share of all revenue for the period, so campaign shares need not add up to 100%.
 */
export const SourcesSection = ({ sources: s }: { sources: SourcesResult }) => {
  const hiddenCampaigns = s.campaignsTotal - s.campaigns.length
  return (
    <AnalyticsSection id="sources" title="Откуда покупатели" isEmpty={s.channels.length === 0}>
      <div className={styles.tableWrapper}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Канал</th>
              <th scope="col" className={styles.num}>Посетителей</th>
              <th scope="col" className={styles.num}>Заказов</th>
              <th scope="col" className={styles.num}>Конверсия</th>
              <th scope="col" className={styles.num}>Выручка</th>
              <th scope="col" className={styles.num}>Доля</th>
            </tr>
          </thead>
          <tbody>
            {s.channels.map(c => (
              <tr key={c.label}>
                <td>{c.label}</td>
                <td className={styles.num}>{visitorsText(c.visitors)}</td>
                <td className={styles.num}>{c.orders}</td>
                <td className={styles.num}>{formatConversion(c.conversion)}</td>
                <td className={styles.num}>{formatKopecksShort(c.kopecks)}</td>
                <td className={styles.num}>{formatPercent(c.share)}</td>
              </tr>
            ))}
          </tbody>
          {s.campaigns.length > 0 && (
            <tbody>
              <tr>
                <th scope="colgroup" colSpan={COLUMN_COUNT} className={styles.groupRow}>По кампаниям</th>
              </tr>
              {s.campaigns.map(c => (
                <tr key={`${c.campaign} ${c.channel}`}>
                  <td>
                    <span>{c.campaign}</span>
                    <span className={styles.muted}>{` · ${c.channel}`}</span>
                  </td>
                  <td className={styles.num}>{visitorsText(c.visitors)}</td>
                  <td className={styles.num}>{c.orders}</td>
                  <td className={styles.num}>{formatConversion(c.conversion)}</td>
                  <td className={styles.num}>{formatKopecksShort(c.kopecks)}</td>
                  <td className={styles.num}>{formatPercent(revenueShare(c.kopecks, s.totalKopecks))}</td>
                </tr>
              ))}
            </tbody>
          )}
        </table>
      </div>
      {hiddenCampaigns > 0 && <p className={styles.note}>{`ещё ${hiddenCampaigns}`}</p>}
      <p className={styles.note}>
        {s.countingStartedOn ? `Посетителей считаем с ${formatDayLabel(s.countingStartedOn)}` : 'Посетителей пока не считали'}
      </p>
    </AnalyticsSection>
  )
}
