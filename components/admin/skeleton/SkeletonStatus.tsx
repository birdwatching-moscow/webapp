import styles from './skeleton.module.css'

const LOADING_TEXT = 'Загрузка…'

/** Visually hidden live region so screen readers announce that content is loading. */
export const SkeletonStatus = () => (
  <span role="status" className={styles.srOnly}>
    {LOADING_TEXT}
  </span>
)
