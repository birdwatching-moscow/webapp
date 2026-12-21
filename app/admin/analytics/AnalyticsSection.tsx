import { EXPLANATIONS, type SectionKey } from '@/lib/admin/analytics/explanations'
import styles from './analytics.module.css'

export const EMPTY_TEXT = 'Нет данных за выбранный период'

interface Props {
  id: SectionKey
  title: string
  isEmpty: boolean
  /** Shown instead of the content when `isEmpty`; defaults to the period wording. */
  emptyText?: string
  children: React.ReactNode
}

/** A dashboard block: heading, «Как считается», then the content or the empty-state text. */
export const AnalyticsSection = ({ id, title, isEmpty, emptyText = EMPTY_TEXT, children }: Props) => {
  const headingId = `analytics-${id}`
  return (
    <section aria-labelledby={headingId} className={styles.section}>
      <h3 id={headingId} className={styles.sectionTitle}>{title}</h3>
      <details className={styles.explain}>
        <summary className={styles.explainSummary}>Как считается</summary>
        <p className={styles.explainText}>{EXPLANATIONS[id]}</p>
      </details>
      {isEmpty ? <p className={styles.empty}>{emptyText}</p> : children}
    </section>
  )
}
