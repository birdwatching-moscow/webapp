import { PAGE_H1 } from '@/lib/seo/pageHeadings'
import type { PublicFaqEntry } from '@/types/faq'
import { FaqAnswer } from './FaqAnswer'
import styles from './FAQ.module.css'

export const FAQ = ({ items }: { items: PublicFaqEntry[] }) => (
  <main className={styles.page}>
    <div className={styles.content}>
      <header className={styles.header}>
        <h1 className={`text-display ${styles.heading}`}>{PAGE_H1.faq}</h1>
        <p className={`text-body-l ${styles.subtitle}`}>
          Ответы на вопросы о прогулках, экспедициях, записи, экипировке и правовых вопросах.
        </p>
      </header>

      {items.length === 0 ? (
        <p className={`text-body ${styles.empty}`}>Скоро здесь появятся ответы на частые вопросы.</p>
      ) : (
        <dl className={styles.list}>
          {items.map(({ id, question, answer }) => (
            <div key={id} className={styles.item}>
              <dt className={`text-h2 ${styles.question}`}>{question}</dt>
              <dd className={`text-body ${styles.answer}`}>
                <FaqAnswer text={answer} />
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  </main>
)
