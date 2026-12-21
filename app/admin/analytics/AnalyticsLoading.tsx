import styles from './analytics.module.css'

export const LOADING_TEXT = 'Считаем цифры за выбранный период…'

/** Placeholder cards standing in for the first metric blocks. */
const PLACEHOLDER_CARDS = 3

/** Shown while the figures for a newly chosen period or step are being computed. */
export const AnalyticsLoading = () => (
  <div className={styles.loading} aria-busy="true">
    <p role="status" className={styles.loadingText}>{LOADING_TEXT}</p>
    {Array.from({ length: PLACEHOLDER_CARDS }, (_, i) => (
      <div key={i} className={styles.placeholder} aria-hidden="true" />
    ))}
  </div>
)
