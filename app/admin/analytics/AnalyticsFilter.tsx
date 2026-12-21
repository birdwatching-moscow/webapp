import { Button } from '@/components/ui/buttons/Button'
import { ROUTES } from '@/utils/routes'
import type { AnalyticsRange } from '@/lib/admin/analytics/range'
import styles from './analytics.module.css'

/** Plain GET form: the range lives in the address, so it can be bookmarked and needs no client JS. */
export const AnalyticsFilter = ({ range }: { range: AnalyticsRange }) => (
  <form action={ROUTES.admin.analytics} method="get" className={styles.filter}>
    <div className={styles.field}>
      <label htmlFor="analytics-from" className={styles.label}>С</label>
      <input id="analytics-from" name="from" type="date" defaultValue={range.from} className={styles.input} />
    </div>
    <div className={styles.field}>
      <label htmlFor="analytics-to" className={styles.label}>По</label>
      <input id="analytics-to" name="to" type="date" defaultValue={range.to} className={styles.input} />
    </div>
    <div className={styles.field}>
      <label htmlFor="analytics-granularity" className={styles.label}>Шаг</label>
      <select id="analytics-granularity" name="granularity" defaultValue={range.granularity} className={styles.input}>
        <option value="week">Неделя</option>
        <option value="month">Месяц</option>
      </select>
    </div>
    <Button type="submit" size="sm" fullWidth className={styles.submit}>Показать</Button>
  </form>
)
