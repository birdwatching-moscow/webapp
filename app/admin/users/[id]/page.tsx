import Link from 'next/link'
import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { ROUTES } from '@/utils/routes'
import { AdminTableSkeleton } from '@/components/admin/skeleton/AdminTableSkeleton'
import { listKey, type RawParams } from '../../_shared/listUtils'
import { LocalDateTime } from '../LocalDateTime'
import { UserPurchasesSection } from './UserPurchasesSection'
import s from '../../walks/walks.module.css'
import styles from '../users.module.css'

/**
 * Shell: the user lookup stays awaited (404 must happen before streaming); the user card renders
 * immediately and the orders stream in a Suspense keyed by `?page=`.
 */
export default async function UserPurchasesPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<RawParams>
}) {
  const [{ id }, query] = await Promise.all([params, searchParams])

  const user = await prisma.user.findFirst({
    where: { id, deletedAt: null },
    select: { id: true, email: true, name: true, role: true, blockedAt: true, createdAt: true },
  })
  if (!user || user.role !== 'USER') notFound()

  return (
    <div className={s.page}>
      <Link href={ROUTES.admin.users} className={styles.backLink}>← Пользователи</Link>

      <h1 className={s.title}>Пользователь</h1>

      <dl className={styles.infoCard}>
        <div className={styles.infoField}>
          <dt className={s.filterLabel}>Имя</dt>
          <dd className={styles.infoValue}>{user.name}</dd>
        </div>
        <div className={styles.infoField}>
          <dt className={s.filterLabel}>Email</dt>
          <dd className={styles.infoValue}>{user.email}</dd>
        </div>
        <div className={styles.infoField}>
          <dt className={s.filterLabel}>Регистрация</dt>
          <dd className={styles.infoValue}><LocalDateTime iso={user.createdAt.toISOString()} /></dd>
        </div>
        <div className={styles.infoField}>
          <dt className={s.filterLabel}>Статус</dt>
          <dd>
            {user.blockedAt
              ? <span className={`${s.badge} ${styles.statusBlocked}`}>Заблокирован</span>
              : <span className={`${s.badge} ${styles.orderPAID}`}>Активен</span>}
          </dd>
        </div>
      </dl>

      <h2 className={styles.sectionTitle}>Покупки</h2>

      <Suspense key={listKey(query)} fallback={<AdminTableSkeleton />}>
        <UserPurchasesSection userId={user.id} params={query} />
      </Suspense>
    </div>
  )
}
