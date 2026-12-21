import Link from 'next/link'
import { Button } from '@/components/ui/buttons/Button'
import { ROUTES } from '@/utils/routes'
import { ALL_TIME_PERIOD, type AnalyticsRange } from '@/lib/admin/analytics/range'
import styles from './analytics.module.css'

/**
 * Plain GET form: the range lives in the address, so it can be bookmarked and needs no client JS.
 * «За всё время» is a link, not a checkbox: it applies in one click; entering dates + «Показать» leaves it.
 */
export const AnalyticsFilter = ({ range }: { range: AnalyticsRange }) => (
  <form action={ROUTES.admin.analytics} method="get" className={styles.filter}>
    {/* Keeps all time when only the step is changed; entered dates override it */}
    {range.allTime && <input type="hidden" name="period" value={ALL_TIME_PERIOD} />}
    <div className={styles.field}>
      <label htmlFor="analytics-from" className={styles.label}>С</label>
      <input id="analytics-from" name="from" type="date" defaultValue={range.from ?? ''} className={styles.input} />
    </div>
    <div className={styles.field}>
      <label htmlFor="analytics-to" className={styles.label}>По</label>
      <input id="analytics-to" name="to" type="date" defaultValue={range.allTime ? '' : range.to} className={styles.input} />
    </div>
    <div className={styles.field}>
      <label htmlFor="analytics-granularity" className={styles.label}>Шаг</label>
      <select id="analytics-granularity" name="granularity" defaultValue={range.granularity} className={styles.input}>
        <option value="week">Неделя</option>
        <option value="month">Месяц</option>
      </select>
    </div>
    <Button type="submit" size="sm" fullWidth className={styles.submit}>Показать</Button>
    <Link
      href={`${ROUTES.admin.analytics}?period=${ALL_TIME_PERIOD}`}
      aria-current={range.allTime ? 'true' : undefined}
      className={styles.allTime}
    >
      За всё время
    </Link>
  </form>
)
