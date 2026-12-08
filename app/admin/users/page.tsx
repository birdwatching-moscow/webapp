import Link from 'next/link'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { isSuperAdmin } from '@/lib/auth/permissions'
import { changeUserRole, blockUser, unblockUser, deleteUser } from '@/app/admin/users/_actions'
import { ConfirmActionButton } from '@/components/admin/ConfirmActionButton'
import { RoleSelect } from '@/components/admin/RoleSelect'
import { ClickableRow } from '@/components/admin/ClickableRow'
import { UsersFilters } from './UsersFilters'
import { LocalDateTime } from './LocalDateTime'
import { ExportButton } from '../walks/ExportButton'
import { USERS_TABS, usersHref, usersExportHref } from './_tabs'
import { buildUsersWhere, isSearchable, parseUsersTab } from '@/lib/admin/usersWhere'
import { ROUTES } from '@/utils/routes'
import type { Role } from '@/generated/prisma/client'
import s from '../walks/walks.module.css'
import styles from './users.module.css'

const MAX_ROWS = 200

export default async function UsersPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; q?: string }>
}) {
  const { tab: tabParam, q: qParam } = await searchParams
  const activeTab = parseUsersTab(tabParam)
  const searchable = isSearchable(activeTab)
  const q = searchable ? (qParam ?? '').trim() : ''

  const [session, users] = await Promise.all([
    auth(),
    prisma.user.findMany({
      where: buildUsersWhere(activeTab, q),
      orderBy: { createdAt: 'desc' },
      take: MAX_ROWS,
      select: { id: true, email: true, name: true, role: true, blockedAt: true, createdAt: true },
    }),
  ])

  const viewerIsSuperAdmin = session != null && isSuperAdmin(session.user.role)
  const viewerId = session?.user.id

  return (
    <div className={s.page}>
      <div className={s.header}>
        <h1 className={s.title}>Пользователи</h1>
      </div>

      <nav className={s.tabs} aria-label="Фильтр пользователей">
        {USERS_TABS.map(t => (
          <Link
            key={t.id}
            href={usersHref(t.id, q)}
            className={[s.tab, activeTab === t.id ? s.tabActive : ''].filter(Boolean).join(' ')}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {searchable && <UsersFilters initialQ={q} tab={activeTab} />}

      {activeTab === 'all' && (
        <div className={s.allTabActions}>
          <ExportButton href={usersExportHref(activeTab, q)} className={s.exportBtn} />
        </div>
      )}

      {users.length === 0 ? (
        <p className={s.empty}>Нет пользователей</p>
      ) : (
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
        </>
      )}
    </div>
  )
}
