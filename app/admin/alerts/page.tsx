import { ALERT_GROUPS } from '@/lib/admin/alertsContent'
import styles from './page.module.css'

export default function AdminAlertsPage() {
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
