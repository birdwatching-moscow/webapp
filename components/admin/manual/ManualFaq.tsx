import type { FaqItem } from '@/lib/admin/manualContent'
import styles from './Manual.module.css'

type Props = {
  id: string
  title: string
  items: FaqItem[]
}

export const ManualFaq = ({ id, title, items }: Props) => (
  <section id={id} className={styles.section} aria-labelledby={`${id}-title`}>
    <h2 id={`${id}-title`} className={styles.sectionTitle}>{title}</h2>
    <div className={styles.faqList}>
      {items.map(({ question, answer }) => (
        <details key={question} className={styles.faqItem}>
          <summary className={styles.faqQuestion}>{question}</summary>
          <p className={styles.faqAnswer}>{answer}</p>
        </details>
      ))}
    </div>
  </section>
)
