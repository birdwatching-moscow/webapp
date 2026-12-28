import Link from 'next/link'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { isSuperAdmin } from '@/lib/auth/permissions'
import { changeUserRole, blockUser, unblockUser, deleteUser } from '@/app/admin/users/_actions'
import { ConfirmActionButton } from '@/components/admin/ConfirmActionButton'
import { RoleSelect } from '@/components/admin/RoleSelect'
import { ClickableRow } from '@/components/admin/ClickableRow'
import { AdminPagination } from '@/components/admin/AdminPagination'
import { buildUsersWhere, isSearchable, parseUsersTab } from '@/lib/admin/usersWhere'
import { ROUTES } from '@/utils/routes'
import type { Role } from '@/generated/prisma/client'
import { fetchClampedPage, firstParam, type RawParams } from '../_shared/listUtils'
import { LocalDateTime } from './LocalDateTime'
import { usersHref } from './_tabs'
import s from '../walks/walks.module.css'
import styles from './users.module.css'

const PAGE_SIZE = 25

/** The users table and pagination — streamed inside the page's keyed Suspense. */
export const UsersSection = async ({ params }: { params: RawParams }) => {
  const tab = parseUsersTab(firstParam(params.tab))
  const q = isSearchable(tab) ? (firstParam(params.q) ?? '').trim() : ''
  const where = buildUsersWhere(tab, q)

  const [session, { rows: users, total, page, totalPages, from, to }] = await Promise.all([
    auth(),
    fetchClampedPage({
      rawPage: params.page,
      pageSize: PAGE_SIZE,
      count: () => prisma.user.count({ where }),
      fetchRows: (skip, take) => prisma.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
        select: { id: true, email: true, name: true, role: true, blockedAt: true, createdAt: true },
      }),
    }),
  ])

  if (users.length === 0) return <p className={s.empty}>Нет пользователей</p>

  const viewerIsSuperAdmin = session != null && isSuperAdmin(session.user.role)
  const viewerId = session?.user.id

  return (
    <>
      {users.some(u => u.role === 'USER') && (
        <p className={s.countLine}>
          Нажмите на строку пользователя с ролью USER, чтобы открыть историю его покупок
        </p>
      )}
      <div className={s.tableWrapper}>
        <table className={s.table}>
          <thead>
            <tr>
              <th>Email</th>
              <th>Имя</th>
              <th>Роль</th>
              <th>Статус</th>
              <th>Регистрация</th>
              <th>Действия</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => {
              const canBlock = u.id !== viewerId && (viewerIsSuperAdmin || u.role !== 'SUPERADMIN')
              const canManage = u.id !== viewerId && viewerIsSuperAdmin
              const detailsHref = u.role === 'USER' ? `${ROUTES.admin.users}/${u.id}` : null
              const cells = (
              <>
                <td className={styles.emailCell}>
                  {detailsHref
                    ? <Link href={detailsHref} className={styles.emailLink}>{u.email}</Link>
                    : u.email}
                </td>
                <td className={s.muted}>{u.name}</td>
                <td>
                  <span className={`${s.badge} ${styles[`role${u.role}`]}`}>{u.role}</span>
                </td>
                <td>
                  {u.blockedAt && (
                    <span className={`${s.badge} ${styles.statusBlocked}`}>Заблокирован</span>
                  )}
                </td>
                <td className={s.muted}>
                  <LocalDateTime iso={u.createdAt.toISOString()} />
                </td>
                <td className={styles.actionsCell}>
                  <div className={styles.actionsGroup}>
                    {canManage && (
                      <RoleSelect
                        key={u.role}
                        className={s.filterInput}
                        currentRole={u.role}
                        action={async (formData: FormData) => {
                          'use server'
                          await changeUserRole(u.id, formData.get('newRole') as Role)
                        }}
                      />
                    )}
                    {canBlock && (u.blockedAt == null ? (
                      <ConfirmActionButton
                        label="Заблокировать"
                        title="Заблокировать пользователя?"
                        message={`${u.email} будет заблокирован и не сможет войти.`}
                        buttonClassName={`${styles.ghostBtn} ${styles.blockToggle}`}
                        action={async () => {
                          'use server'
                          await blockUser(u.id)
                        }}
                      />
                    ) : (
                      <ConfirmActionButton
                        label="Разблокировать"
                        title="Разблокировать пользователя?"
                        message={`${u.email} снова сможет войти.`}
                        buttonClassName={`${styles.ghostBtn} ${styles.blockToggle}`}
                        action={async () => {
                          'use server'
                          await unblockUser(u.id)
                        }}
                      />
                    ))}
                    {canManage && (
                      <ConfirmActionButton
                        label="Удалить"
                        title="Удалить пользователя?"
                        message={`${u.email} будет удалён из системы.`}
                        secondTitle="Вы точно уверены?"
                        secondMessage="Это действие невозможно отменить. Пользователь будет удалён навсегда."
                        buttonClassName={styles.dangerBtn}
                        action={async () => {
                          'use server'
                          await deleteUser(u.id)
                        }}
                      />
                    )}
                  </div>
                </td>
              </>
              )
              return detailsHref ? (
                <ClickableRow key={u.id} href={detailsHref} className={s.tableRow}>{cells}</ClickableRow>
              ) : (
                <tr key={u.id}>{cells}</tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <AdminPagination
        page={page}
        totalPages={totalPages}
        total={total}
        from={from}
        to={to}
        buildHref={p => usersHref(tab, q, p)}
      />
    </>
  )
}
