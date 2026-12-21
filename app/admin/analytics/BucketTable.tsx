import { formatBucketLabel } from '@/lib/admin/analytics/format'
import { formatKopecksShort } from '@/utils/formatMoney'
import type { BucketValue, Granularity } from '@/types/analytics'
import styles from './analytics.module.css'

interface Props {
  rows: BucketValue[]
  granularity: Granularity
  valueLabel: string
  kind: 'money' | 'count'
}

/** Values per week or month, as a two-column table. */
export const BucketTable = ({ rows, granularity, valueLabel, kind }: Props) => (
  <div className={styles.tableWrapper}>
    <table className={styles.table}>
      <thead>
        <tr>
          <th scope="col">{granularity === 'week' ? 'Неделя' : 'Месяц'}</th>
          <th scope="col" className={styles.num}>{valueLabel}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(r => (
          <tr key={r.bucket}>
            <td>{formatBucketLabel(r.bucket, granularity)}</td>
            <td className={styles.num}>{kind === 'money' ? formatKopecksShort(r.value) : r.value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
)
