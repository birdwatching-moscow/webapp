import styles from './analytics.module.css'

/** «показаны 50 из N» under a capped table; nothing when every row is shown. */
export const RowLimitNote = ({ shown, total }: { shown: number; total: number }) =>
  total > shown ? <p className={styles.note}>{`показаны ${shown} из ${total}`}</p> : null
