import type { PermissionRow, ViewerRole } from '@/lib/admin/manualContent'
import styles from './Manual.module.css'

type Props = {
  id: string
  title: string
  rows: PermissionRow[]
  viewerRole: ViewerRole
}

const PermissionCell = ({ allowed }: { allowed: boolean }) => (
  <td className={allowed ? styles.allowed : styles.denied}>
    <span className={styles.cellIcon} aria-hidden="true">{allowed ? '✓' : '✗'}</span>
    {allowed ? 'Можно' : 'Нельзя'}
  </td>
)

export const ManualPermissionTable = ({ id, title, rows, viewerRole }: Props) => (
  <section id={id} className={styles.section} aria-labelledby={`${id}-title`}>
    <h2 id={`${id}-title`} className={styles.sectionTitle}>{title}</h2>
    <p className={styles.intro}>
      Обе роли работают со всеми разделами админки. Разница — только в управлении пользователями.
    </p>

    <div className={styles.tableWrap} role="region" aria-labelledby={`${id}-caption`} tabIndex={0}>
      <table className={styles.table}>
        <caption id={`${id}-caption`} className={styles.caption}>Что может каждая роль</caption>
        <thead>
          <tr>
            <th scope="col">Действие</th>
            <th scope="col">ADMIN</th>
            <th scope="col">SUPERADMIN</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(row => {
            const superadminOnly = row.superadmin && !row.admin
            return (
              <tr key={row.id} className={superadminOnly ? styles.superOnlyRow : undefined}>
                <th scope="row">
                  <span className={styles.actionLabel}>{row.label}</span>
                  {superadminOnly && viewerRole === 'ADMIN' && (
                    <span className={styles.badges}>
                      <span className={styles.badgeUnavailable}>Недоступно для вашей роли</span>
                    </span>
                  )}
                </th>
                <PermissionCell allowed={row.admin} />
                <PermissionCell allowed={row.superadmin} />
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  </section>
)
