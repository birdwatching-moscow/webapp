import styles from './WalksTable.module.css'

export const WalksTableHeader = () => (
  <div className={styles.headerRow} role="presentation">
    <span className={`text-label ${styles.colDate}`}>Дата</span>
    <span className={`text-label ${styles.colTitle}`}>Место</span>
    <span className={`text-label ${styles.colPrice}`}>Цена</span>
    <span className={`text-label ${styles.colTickets}`}>Осталось билетов</span>
  </div>
)
