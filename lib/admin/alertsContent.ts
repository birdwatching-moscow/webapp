/**
 * Short, non-technical description of every configured alert, shown on /admin/alerts.
 * `name` matches the monitor/heartbeat name or the incident name in BetterStack (= email subject),
 * so an admin can find the alert by the email they received. Setup details: dev/infrastructure.md.
 */

export type AlertInfo = { name: string; when: string; action: string }
export type AlertGroup = { id: string; title: string; intro: string; alerts: AlertInfo[] }

export const ALERT_GROUPS: AlertGroup[] = [
  {
    id: 'uptime',
    title: 'Сайт и сервер',
    intro: 'BetterStack проверяет сайт и сервер снаружи. Срабатывает, даже если сайт полностью лежит.',
    alerts: [
      {
        name: 'prod-site / prod-walks / staging-site',
        when: 'Сайт или страница прогулок не открывается (ошибка или пустая страница).',
        action: 'Откройте сайт в браузере. Если не открывается — сразу сообщите разработчикам.',
      },
      {
        name: 'walk-reminders-staging / walk-reminders-prod',
        when: 'Больше часа не запускалась рассылка напоминаний о прогулках или она закончилась ошибкой.',
        action: 'Участники могут не получить напоминание. Сообщите разработчикам.',
      },
      {
        name: 'server-disk',
        when: 'Диск сервера заполнен больше чем на 80 %.',
        action: 'Сообщите разработчикам: при полном диске сайт и база перестанут работать.',
      },
      {
        name: 'server-pm2',
        when: 'Приложение на сервере упало или перезапускается по кругу.',
        action: 'Проверьте, открывается ли сайт, и сообщите разработчикам.',
      },
      {
        name: 'db-backup-prod',
        when: 'За сутки не сделана резервная копия базы данных.',
        action: 'Сообщите разработчикам: без копии данные нельзя будет восстановить.',
      },
    ],
  },
  {
    id: 'events',
    title: 'События на сайте',
    intro: 'BetterStack следит за записями в логах сайта. В теме письма — название и среда (staging или production).',
    alerts: [
      {
        name: 'Error spike',
        when: 'Больше 10 ошибок на сайте за 5 минут.',
        action: 'Проверьте, работают ли покупка и вход, и сообщите разработчикам.',
      },
      {
        name: 'Admin role changed',
        when: 'Кому-то изменили роль (например, сделали администратором).',
        action: 'Если это сделали не вы и не коллега — сразу сообщите: возможно, взломан аккаунт администратора.',
      },
      {
        name: 'User blocked/deleted',
        when: 'Пользователя заблокировали, разблокировали или удалили.',
        action: 'Если это сделали не вы и не коллега — проверьте раздел «Пользователи» и сообщите разработчикам.',
      },
      {
        name: 'Admin password guessing',
        when: '5 и больше неверных паролей администратора за 15 минут.',
        action: 'Если это были не вы — кто-то подбирает пароль. Смените пароль и сообщите разработчикам.',
      },
      {
        name: 'Rate-limit burst',
        when: 'Больше 50 срабатываний защиты от частых запросов за 10 минут.',
        action: 'Кто-то подбирает коды или пароли либо заваливает формы. Сообщите разработчикам.',
      },
      {
        name: 'Email-code anomaly',
        when: 'С одного адреса запросили коды входа для 5 и больше разных почт за 10 минут.',
        action: 'Кто-то перебирает почты пользователей. Сообщите разработчикам.',
      },
      {
        name: 'Cron endpoint probing',
        when: 'Рассылку напоминаний вызвали с неверным ключом 2 и больше раз за час.',
        action: 'Попытка вызвать рассылку снаружи или сбой настройки — напоминания могут не уйти. Сообщите разработчикам.',
      },
      {
        name: 'ЮKassa IP not allowlisted',
        when: '3 и больше уведомлений об оплате пришли не с адресов ЮKassa за час.',
        action: 'Подделка уведомлений или ЮKassa сменила адреса — тогда оплаты не подтверждаются. Сообщите разработчикам срочно.',
      },
    ],
  },
]
