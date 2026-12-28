import Link from 'next/link'
import { ROUTES } from '@/utils/routes'
import { FaqForm } from '../FaqForm'
import styles from '../faq.module.css'

export default function NewFaqPage() {
  return (
    <div className={styles.formPage}>
      <div className={styles.topBar}>
        <Link href={ROUTES.admin.faq} className={styles.backBtn}>← FAQ</Link>
        <h1 className={styles.pageTitle}>Новый вопрос</h1>
      </div>
      <FaqForm />
    </div>
  )
}
