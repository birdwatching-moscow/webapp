import styles from './BirdIdSchedule.module.css'

const DISCLAIMER =
  'Расписание может меняться в процессе обучения, зависит от погодных условий, прилета птиц, занятости преподавателей'

type Props = {
  schedule: string | null
  seminars: string | null
}

export const BirdIdSchedule = ({ schedule, seminars }: Props) => (
  <section className={styles.section}>
    <div className={styles.header}>
      <h2 className={`text-h1 ${styles.title}`}>Примерное расписание</h2>
      <p className={`text-body-l ${styles.disclaimer}`}>{DISCLAIMER}</p>
    </div>

    <div className={styles.content}>
      {schedule && (
        <div className={styles.subsection}>
          <h3 className={`text-h2 ${styles.subheading}`}>Полевые занятия</h3>
          <p className={`text-body ${styles.text}`}>{schedule}</p>
        </div>
      )}
      {seminars && (
        <div className={styles.subsection}>
          <h3 className={`text-h2 ${styles.subheading}`}>Семинары и лекции</h3>
          <p className={`text-body ${styles.text}`}>{seminars}</p>
        </div>
      )}
    </div>
  </section>
)
