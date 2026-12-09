import type { ViewerRole } from '@/lib/admin/manualContent'
import styles from './Manual.module.css'

const ROLE_DESCRIPTION: Record<'ADMIN' | 'SUPERADMIN' | 'unknown', string> = {
  ADMIN:
    'Вам доступны все разделы админки. Менять роли, удалять пользователей и блокировать SUPERADMIN может только SUPERADMIN — в таблице ниже эти строки отмечены.',
  SUPERADMIN:
    'Вам доступно всё: все разделы админки, смена ролей, удаление пользователей и блокировка других SUPERADMIN.',
  unknown:
    'Не получилось определить вашу роль. Обновите страницу или войдите заново.',
}

type Props = { role: ViewerRole }

export const ManualRoleCard = ({ role }: Props) => (
  <section className={styles.roleCard} data-testid="manual-role-card" aria-label="Ваша роль">
    <p className={styles.roleTitle}>
      Ваша роль: <strong className={styles.roleName}>{role ?? 'не определена'}</strong>
    </p>
    <p className={styles.roleText}>{ROLE_DESCRIPTION[role ?? 'unknown']}</p>
  </section>
)
