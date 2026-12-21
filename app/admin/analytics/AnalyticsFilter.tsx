import { Button } from '@/components/ui/buttons/Button'
import { ROUTES } from '@/utils/routes'
import { buildFilterLinks } from '@/lib/admin/analytics/filterLinks'
import { formatRangeLabel } from '@/lib/admin/analytics/format'
import { addDays, DEFAULT_RANGE_DAYS, type AnalyticsRange } from '@/lib/admin/analytics/range'
import { FilterChips } from './FilterChips'
import styles from './analytics.module.css'

interface Props {
  range: AnalyticsRange
  /** Today's Moscow date, `YYYY-MM-DD`. */
  today: string
}

/**
 * No client JS: presets and the step are links (one click, current one highlighted);
 * custom dates are a GET form, collapsed unless the range on screen is custom.
 */
export const AnalyticsFilter = ({ range, today }: Props) => {
  const { periods, steps, isCustom } = buildFilterLinks(range, today)
  const step = range.granularity === 'week' ? 'по неделям' : 'по месяцам'
  const shown = range.allTime || range.from === null ? 'всё время' : formatRangeLabel(range.from, range.to)
  // All time has no dates of its own: prefill the last 30 days so the fields are never blank
  const from = range.from ?? addDays(range.to, 1 - DEFAULT_RANGE_DAYS)

  return (
    <div className={styles.filter}>
      <FilterChips id="analytics-period" label="Период" links={periods} />
      <FilterChips id="analytics-step" label="Шаг" links={steps} />

      <details open={isCustom} className={styles.custom}>
        <summary className={styles.customSummary}>Свои даты</summary>
        <form action={ROUTES.admin.analytics} method="get" className={styles.customForm}>
          <input type="hidden" name="granularity" value={range.granularity} />
          <div className={styles.field}>
            <label htmlFor="analytics-from" className={styles.label}>С</label>
            <input id="analytics-from" name="from" type="date" defaultValue={from} className={styles.input} />
          </div>
          <div className={styles.field}>
            <label htmlFor="analytics-to" className={styles.label}>По</label>
            <input id="analytics-to" name="to" type="date" defaultValue={range.to} className={styles.input} />
          </div>
          <Button type="submit" size="sm" fullWidth className={styles.submit}>Показать</Button>
        </form>
      </details>

      <p className={styles.status}>{`Показано: ${shown}, ${step}`}</p>
    </div>
  )
}
