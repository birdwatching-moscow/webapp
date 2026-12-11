import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { isSuperAdmin } from '@/lib/auth/permissions'
import { ALERT_GROUPS } from '@/lib/admin/alertsContent'
import { fallbackAlertRecipients } from '@/lib/alertRecipients'
import { AlertRecipientsForm } from './AlertRecipientsForm'
import styles from './page.module.css'

/** The list as stored in the DB (fresh, not the alert cache). A read failure falls back like the alerts do. */
async function readRecipients(): Promise<{ list: string[]; fromAdmin: boolean }> {
  try {
    const rows = await prisma.alertRecipient.findMany({ select: { email: true }, orderBy: { createdAt: 'asc' } })
    if (rows.length > 0) return { list: rows.map(r => r.email), fromAdmin: true }
  } catch {
    // fall through to the server default
  }
  return { list: fallbackAlertRecipients(), fromAdmin: false }
}

/** The form shows one address per line. */
const NEWLINE = '\n'

export default async function AdminAlertsPage() {
  const [session, recipients] = await Promise.all([auth(), readRecipients()])
  const role = session?.user?.role
  const canEdit = role ? isSuperAdmin(role) : false

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Алерты</h1>
        <p className={styles.lead}>
          Письма о проблемах приходят от BetterStack с адреса alerts@alerts.betterstack.com. В теме — название
          алерта из списка ниже. Нажмите в письме «Acknowledge», чтобы подтвердить, что увидели: инцидент закроется
          сам, когда проблема пропадёт.
        </p>
        <p className={styles.lead}>
          Отдельно сам сайт присылает письмо о каждой ошибке — тема начинается с адреса сайта и «error in …».
          Самое срочное из них — «payment amount mismatch» или «matches no order»: клиент заплатил, но не получил
          билеты. Свяжитесь с клиентом и сообщите разработчикам.
        </p>
      </header>

      <section className={styles.group} aria-labelledby="alerts-recipients">
        <h2 id="alerts-recipients" className={styles.groupTitle}>Кому приходят письма об ошибках</h2>
        <p className={styles.source}>
          {recipients.fromAdmin ? 'Список задан в админке' : 'Список по умолчанию на сервере'}
        </p>
        {canEdit ? (
          <AlertRecipientsForm initialValue={recipients.list.join(NEWLINE)} />
        ) : (
          <>
            <ul className={styles.recipientList}>
              {recipients.list.map(email => <li key={email}>{email}</li>)}
            </ul>
            <p className={styles.note}>Изменять список может только суперадминистратор.</p>
          </>
        )}
        <p className={styles.note}>
          Уведомления BetterStack (мониторинг доступности и логов) приходят участникам команды в BetterStack и настраиваются там.
        </p>
      </section>

      {ALERT_GROUPS.map(group => (
        <section key={group.id} className={styles.group} aria-labelledby={`alerts-${group.id}`}>
          <h2 id={`alerts-${group.id}`} className={styles.groupTitle}>{group.title}</h2>
          <p className={styles.groupIntro}>{group.intro}</p>
          <ul className={styles.list}>
            {group.alerts.map(alert => (
              <li key={alert.name} className={styles.alert}>
                <h3 className={styles.alertName}>{alert.name}</h3>
                <p className={styles.when}>{alert.when}</p>
                <p className={styles.action}>{alert.action}</p>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
