import { prisma } from '@/lib/prisma'
import { FAQ_ADMIN_SELECT, FAQ_ORDER_BY } from '@/lib/faqQuery'
import { ROUTES } from '@/utils/routes'
import { Button } from '@/components/ui/buttons/Button'
import { FaqList } from './FaqList'
import styles from './faq.module.css'

export default async function AdminFaqPage() {
  const items = await prisma.faq.findMany({ select: FAQ_ADMIN_SELECT, orderBy: FAQ_ORDER_BY })

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>FAQ</h1>
        <Button as="a" href={ROUTES.admin.faqNew} size="sm">
          + Добавить вопрос
        </Button>
      </div>

      {/* Keyed by the id list so a delete (router.refresh) remounts it with the fresh items. */}
      <FaqList key={items.map(i => i.id).join(',')} initialItems={items} />
    </div>
  )
}
