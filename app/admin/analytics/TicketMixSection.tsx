import { formatPercent } from '@/lib/admin/analytics/format'
import type { TicketMixResult } from '@/types/analytics'
import { AnalyticsSection } from './AnalyticsSection'
import { StatList } from './StatList'
import styles from './analytics.module.css'

const NO_TYPE_LABEL = 'Без типа (старые заказы)'

export const TicketMixSection = ({ ticketMix: t }: { ticketMix: TicketMixResult }) => (
  <AnalyticsSection id="ticketMix" title="Типы билетов и бинокли" isEmpty={t.totalUnits === 0}>
    <StatList items={[
      { label: 'Билетов', value: t.totalUnits },
      { label: 'С биноклем', value: `${formatPercent(t.binocularShare)} (${t.binocularUnits})` },
    ]} />
    <div className={styles.tableWrapper}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">Тип билета</th>
            <th scope="col" className={styles.num}>Билетов</th>
            <th scope="col" className={styles.num}>Доля</th>
          </tr>
        </thead>
        <tbody>
          {t.types.map(row => (
            <tr key={row.name ?? NO_TYPE_LABEL}>
              <td>{row.name ?? NO_TYPE_LABEL}</td>
              <td className={styles.num}>{row.units}</td>
              <td className={styles.num}>{formatPercent(row.share)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </AnalyticsSection>
)
