import { formatPercent } from '@/lib/admin/analytics/format'
import { formatKopecksShort } from '@/utils/formatMoney'
import type { SourcesResult } from '@/types/analytics'
import { AnalyticsSection } from './AnalyticsSection'
import styles from './analytics.module.css'

/** «Откуда покупатели»: paid orders by channel, then the top campaigns. */
export const SourcesSection = ({ sources: s }: { sources: SourcesResult }) => {
  const hiddenCampaigns = s.campaignsTotal - s.campaigns.length
  return (
    <AnalyticsSection id="sources" title="Откуда покупатели" isEmpty={s.orders === 0}>
      <p className={styles.note}>{`Заказов без источника: ${s.unknownOrders}`}</p>
      <div className={styles.tableWrapper}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Канал</th>
              <th scope="col" className={styles.num}>Заказов</th>
              <th scope="col" className={styles.num}>Выручка</th>
              <th scope="col" className={styles.num}>Доля</th>
            </tr>
          </thead>
          <tbody>
            {s.channels.map(c => (
              <tr key={c.label}>
                <td>{c.label}</td>
                <td className={styles.num}>{c.orders}</td>
                <td className={styles.num}>{formatKopecksShort(c.kopecks)}</td>
                <td className={styles.num}>{formatPercent(c.share)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {s.campaigns.length > 0 && (
        <>
          <h3 className={styles.subTitle}>По кампаниям</h3>
          <div className={styles.tableWrapper}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Кампания · канал</th>
                  <th scope="col" className={styles.num}>Заказов</th>
                  <th scope="col" className={styles.num}>Выручка</th>
                </tr>
              </thead>
              <tbody>
                {s.campaigns.map(c => (
                  <tr key={`${c.campaign} ${c.channel}`}>
                    <td>
                      <span>{c.campaign}</span>
                      <span className={styles.muted}>{` · ${c.channel}`}</span>
                    </td>
                    <td className={styles.num}>{c.orders}</td>
                    <td className={styles.num}>{formatKopecksShort(c.kopecks)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {hiddenCampaigns > 0 && <p className={styles.note}>{`ещё ${hiddenCampaigns}`}</p>}
        </>
      )}
    </AnalyticsSection>
  )
}
