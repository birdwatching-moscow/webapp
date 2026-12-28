import type { ManualSection as ManualSectionData } from '@/lib/admin/manualContent'
import styles from './Manual.module.css'

type Props = { section: ManualSectionData }

export const ManualSection = ({ section }: Props) => {
  const { id, title, intro, can, steps, restrictions } = section
  const titleId = `${id}-title`

  return (
    <section id={id} className={styles.section} aria-labelledby={titleId}>
      <h2 id={titleId} className={styles.sectionTitle}>{title}</h2>
      <p className={styles.intro}>{intro}</p>

      <h3 className={styles.subTitle}>Что можно</h3>
      <ul className={styles.canList}>
        {can.map(item => <li key={item}>{item}</li>)}
      </ul>

      {steps.map(step => (
        <div key={step.title} id={step.id} className={styles.steps}>
          <h3 className={styles.subTitle}>{step.title}</h3>
          <ol className={styles.stepList}>
            {step.items.map(item => <li key={item}>{item}</li>)}
          </ol>
        </div>
      ))}

      <div className={styles.callout}>
        <h3 className={styles.calloutTitle}>Нельзя / ограничения</h3>
        <ul className={styles.calloutList}>
          {restrictions.map(item => <li key={item}>{item}</li>)}
        </ul>
      </div>
    </section>
  )
}
