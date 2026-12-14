import Link from 'next/link'
import { notFound } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { FAQ_ADMIN_SELECT } from '@/lib/faqQuery'
import { ROUTES } from '@/utils/routes'
import { parsePositiveIntId } from '@/utils/parsePositiveIntId'
import { FaqForm } from '../FaqForm'
import styles from '../faq.module.css'

export default async function EditFaqPage({ params }: { params: Promise<{ id: string }> }) {
  const id = parsePositiveIntId((await params).id)
  if (id === null) notFound()

  const item = await prisma.faq.findUnique({ where: { id }, select: FAQ_ADMIN_SELECT })
  if (!item) notFound()

  return (
    <div className={styles.formPage}>
      <div className={styles.topBar}>
        <Link href={ROUTES.admin.faq} className={styles.backBtn}>← FAQ</Link>
        <h1 className={styles.pageTitle}>Редактирование вопроса</h1>
      </div>
      <FaqForm item={item} />
    </div>
  )
}
