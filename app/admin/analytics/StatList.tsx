import styles from './analytics.module.css'

interface Props {
  items: { label: string; value: React.ReactNode }[]
}

/** Headline figures of a section, as label / value pairs. */
export const StatList = ({ items }: Props) => (
  <dl className={styles.stats}>
    {items.map(({ label, value }) => (
      <div key={label} className={styles.stat}>
        <dt className={styles.statLabel}>{label}</dt>
        <dd className={styles.statValue}>{value}</dd>
      </div>
    ))}
  </dl>
)
