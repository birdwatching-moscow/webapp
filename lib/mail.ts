import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2'
import {
  POSTBOX_DEFAULT_FROM_ADDRESS,
  POSTBOX_DEFAULT_FROM_NAME,
} from '@/lib/constants'
import { escapeHtml, ticketInfoToHtml, ticketInfoToText } from '@/lib/ticketInfoEmail'
import { formatMoscowDayMonth, formatMoscowLongDate, formatMoscowTime } from '@/lib/moscowTime'
import { makeSupportReference } from '@/utils/supportReference'
import { pluralRu } from '@/utils/pluralRu'
import { ROUTES } from '@/utils/routes'
import { createLogger, composeSinks, defaultSink, type Logger, type LogContext } from '@/lib/logger'
import { createLogtailSink } from '@/lib/logtailSink'

export type MailKind = 'welcome' | 'password-reset' | 'order-paid' | 'walk-reminder' | 'login-code' | 'contact-request' | 'contact-confirmation' | 'error-alert' | 'alert-recipients-changed' | 'alert-test' | 'open-issues-digest'

interface MailTemplate {
  subject: string
  html: string
  text: string
}

const sesClient = new SESv2Client({
  endpoint: 'https://postbox.cloud.yandex.net',
  region: 'ru-central1',
  credentials: {
    accessKeyId:     process.env.POSTBOX_KEY_ID     ?? '',
    secretAccessKey: process.env.POSTBOX_KEY_SECRET ?? '',
  },
})

// ── Shared primitives ──────────────────────────────────────────────────────

function appUrl(): string {
  return (process.env.APP_URL ?? 'http://localhost:3000').replace(/\/$/, '')
}

const BM_ICON = `<table cellpadding="0" cellspacing="0" role="presentation"><tr>
  <td style="vertical-align: middle; padding-right: 10px;">
    <svg width="28" height="28" viewBox="0 0 180 180" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M45.8429 11.6128C51.4829 11.6128 56.2176 12.7605 60.0464 15.0556C63.8755 17.3513 66.761 20.3246 68.6962 23.973C70.631 27.5802 71.5962 31.3955 71.5962 35.4125C71.5958 40.2894 70.3807 44.4691 67.9523 47.9529C66.3858 50.2386 64.4502 52.0392 62.1573 53.3724C65.92 54.9172 68.9412 57.2122 71.2243 60.2531C74.2711 64.2705 75.7979 68.9646 75.7979 74.3348C75.7978 79.5408 74.7464 84.0727 72.6466 87.926C70.5882 91.7783 67.5622 94.7912 63.5697 96.9635C59.6176 99.0949 54.8198 100.161 49.1802 100.161H10.8871V11.6128H45.8429ZM126.649 149.578L158.705 82.9823H170.501V171.471H158.273V110.9L129.554 171.531H123.689L94.9049 110.9V171.531H82.7419V82.9823H94.4123L126.649 149.578ZM23.9798 87.926H47.2C50.1232 87.926 52.7399 87.3715 55.0456 86.2647C57.3914 85.1583 59.2216 83.5791 60.539 81.5307C61.8975 79.4404 62.5793 76.9586 62.5795 74.0896C62.5795 71.4252 61.9841 69.0251 60.7903 66.8936C59.6374 64.7209 57.9474 63.0192 55.7241 61.7894C53.542 60.5187 50.9684 59.8828 48.0041 59.8828H23.9798V87.926ZM23.9798 47.7678H45.657C48.0448 47.7678 50.1864 47.2993 52.0802 46.3566C54.0153 45.3727 55.5372 43.9769 56.6488 42.1731C57.8016 40.3284 58.3778 38.1152 58.3778 35.5326C58.3776 32.0895 57.2254 29.2591 54.9199 27.0456C52.6144 24.8331 49.5262 23.7278 45.657 23.7278H23.9798V47.7678Z" fill="#26241f"/>
    </svg>
  </td>
  <td style="vertical-align: middle;">
    <span style="font-family: 'Montserrat', Arial, sans-serif; font-weight: 600; font-size: 15px; color: #26241f; white-space: nowrap; letter-spacing: -0.01em;">Birdwatching Moscow</span>
  </td>
</tr></table>`

/** Full HTML email document. Rows are table rows inserted between the logo and footer. */
function emailHtml(rows: string[]): string {
  const url = appUrl()
  return `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Montserrat:wght@600&family=Manrope:wght@500;600&display=swap');
    body { margin: 0; padding: 0; background-color: #fffff8; }
    table { border-collapse: collapse; }
    @media (max-width: 600px) { .outer { padding: 24px 16px !important; } }
  </style>
</head>
<body style="margin: 0; padding: 0; background-color: #fffff8;">
  <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="background-color: #fffff8;">
    <tr>
      <td class="outer" align="center" style="padding: 48px 24px;">
        <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="max-width: 600px;">
          <tr><td style="padding-bottom: 40px; border-bottom: 1px solid #d6d5c4;">${BM_ICON}</td></tr>
          ${rows.join('')}
          <tr>
            <td style="padding-top: 32px; padding-bottom: 48px; border-top: 1px solid #d6d5c4;">
              <p style="margin: 0; font-family: 'Manrope', Arial, sans-serif; font-weight: 500; font-size: 13px; color: #806870;">
                &copy; Birdwatching Moscow &nbsp;&middot;&nbsp;
                <a href="${url}" style="color: #806870; text-decoration: underline;">birdwatching.moscow</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`
}

/** Montserrat 40px heading + Manrope 600 20px muted subtitle. */
function rowHero(heading: string, subtitle: string): string {
  return `
          <tr><td style="padding-top: 64px; padding-bottom: 16px;">
            <h1 style="margin: 0; font-family: 'Montserrat', Arial, sans-serif; font-weight: 600; font-size: 40px; line-height: 44px; color: #26241f;">${heading}</h1>
          </td></tr>
          <tr><td>
            <p style="margin: 0; font-family: 'Manrope', Arial, sans-serif; font-weight: 600; font-size: 20px; line-height: 24px; color: #806870;">${subtitle}</p>
          </td></tr>`
}

/** Montserrat 24px section title + Manrope 500 16px body below it. */
function rowSection(heading: string, body: string): string {
  return `
          <tr><td style="padding-top: 64px;">
            <p style="margin: 0 0 8px; font-family: 'Montserrat', Arial, sans-serif; font-weight: 600; font-size: 24px; line-height: 32px; color: #26241f;">${heading}</p>
            <p style="margin: 0; font-family: 'Manrope', Arial, sans-serif; font-weight: 500; font-size: 16px; line-height: 20px; color: #26241f;">${body}</p>
          </td></tr>`
}

/** Manrope 500 16px body text. */
function rowBody(html: string, topPadding = 64): string {
  return `
          <tr><td style="padding-top: ${topPadding}px;">
            <p style="margin: 0; font-family: 'Manrope', Arial, sans-serif; font-weight: 500; font-size: 16px; line-height: 20px; color: #26241f;">${html}</p>
          </td></tr>`
}

/** Full-width blue CTA button. */
function rowButton(href: string, label: string, topPadding = 64): string {
  return `
          <tr><td style="padding-top: ${topPadding}px; padding-bottom: 32px;">
            <table width="100%" cellpadding="0" cellspacing="0" role="presentation"><tr>
              <td style="border-radius: 12px; background-color: #3f4fa6;">
                <a href="${href}" style="display: block; padding: 20px 48px; font-family: 'Manrope', Arial, sans-serif; font-weight: 600; font-size: 18px; line-height: 24px; color: #ffffff; text-decoration: none; border-radius: 12px; text-align: center;">${label}</a>
              </td>
            </tr></table>
          </td></tr>`
}

/** Escape user-supplied strings before inserting into HTML. */
const esc = escapeHtml

/** Manrope 500 14px muted small-print text. */
function rowNote(html: string, topPadding = 24, bottomPadding = 32): string {
  return `
          <tr><td style="padding-top: ${topPadding}px; padding-bottom: ${bottomPadding}px;">
            <p style="margin: 0; font-family: 'Manrope', Arial, sans-serif; font-weight: 500; font-size: 14px; line-height: 20px; color: #806870;">${html}</p>
          </td></tr>`
}

// ── Templates ──────────────────────────────────────────────────────────────

function welcomeTemplate(data: Record<string, string>): MailTemplate {
  const name = data.name ?? ''
  const url = appUrl()
  return {
    subject: 'Добро пожаловать в Birdwatching Moscow!',
    html: emailHtml([
      rowHero(`Добро пожаловать, ${esc(name)}!`, 'Рады видеть вас!'),
      rowSection('Прогулки и экспедиции', 'Записывайтесь на орнитологические прогулки и экспедиции по наблюдению за птицами в Москве и Подмосковье. Мероприятия проходят круглый год.'),
      rowButton(`${url}/walks`, 'Смотреть прогулки'),
    ]),
    text: `Добро пожаловать, ${name}!\n\nРады видеть вас в сообществе любителей птиц.\n\nЗаписывайтесь на орнитологические прогулки и экспедиции по наблюдению за птицами в Москве и Подмосковье. Мероприятия проходят круглый год.\n\nСмотреть прогулки: ${url}/walks`,
  }
}

function passwordResetTemplate(data: Record<string, string>): MailTemplate {
  const link = data.link ?? ''
  return {
    subject: 'Сброс пароля — Birdwatching Moscow',
    html: emailHtml([
      rowHero('Сброс пароля', 'Пришла заявка на смену пароля'),
      rowBody('Перейдите по ссылке ниже, чтобы задать новый пароль. Ссылка действует 1 час.'),
      rowButton(link, 'Задать новый пароль', 32),
      rowNote('Если вы не запрашивали сброс пароля — просто проигнорируйте это письмо.'),
    ]),
    text: `Вы запросили сброс пароля. Перейдите по ссылке, чтобы задать новый пароль: ${link}\n\nЕсли вы не запрашивали сброс пароля, просто игнорируйте это письмо.`,
  }
}

function ticketPlural(n: number): string {
  if (n % 100 >= 11 && n % 100 <= 14) return 'билетов'
  const r = n % 10
  if (r === 1) return 'билет'
  if (r >= 2 && r <= 4) return 'билета'
  return 'билетов'
}

/** «Информация в билете» fields, in the order they appear in emails. */
const TICKET_INFO_SECTIONS = [
  ['ticketDateTime', 'Дата и время'],
  ['meetingPoint',   'Место встречи'],
  ['directions',     'Как добраться'],
  ['accompaniment',  'Сопровождение'],
  ['importantInfo',  'Важная информация'],
] as const

function ticketInfoParts(data: Record<string, string>): { html: string[]; text: string } {
  const filled = TICKET_INFO_SECTIONS
    .map(([key, heading]) => ({ heading, value: (data[key] ?? '').trim() }))
    .filter(s => s.value !== '')
  return {
    html: filled.map(s => rowSection(s.heading, ticketInfoToHtml(s.value))),
    text: filled.map(s => `\n\n${s.heading}\n${ticketInfoToText(s.value)}`).join(''),
  }
}

type WalkDetails = { title: string; dateTimeLine: string; location: string; ticketCount: number }

function walkDetailsRow({ title, dateTimeLine, location, ticketCount }: WalkDetails): string {
  return `<tr><td style="padding-top: 64px;">
            <p style="margin: 0 0 8px; font-family: 'Montserrat', Arial, sans-serif; font-weight: 600; font-size: 24px; line-height: 32px; color: #26241f;">${esc(title)}</p>
            ${dateTimeLine ? `<p style="margin: 0 0 4px; font-family: 'Manrope', Arial, sans-serif; font-weight: 500; font-size: 16px; line-height: 20px; color: #806870;">${esc(dateTimeLine)}</p>` : ''}
            ${location ? `<p style="margin: 0 0 16px; font-family: 'Manrope', Arial, sans-serif; font-weight: 500; font-size: 16px; line-height: 20px; color: #806870;">${esc(location)}</p>` : ''}
            <p style="margin: 0; font-family: 'Manrope', Arial, sans-serif; font-weight: 600; font-size: 16px; line-height: 20px; color: #26241f;">${ticketCount} ${ticketPlural(ticketCount)}</p>
          </td></tr>`
}

function walkDetailsText({ title, dateTimeLine, location, ticketCount }: WalkDetails): string {
  return `${title}${dateTimeLine ? `\n${dateTimeLine}` : ''}${location ? `\n${location}` : ''}\n${ticketCount} ${ticketPlural(ticketCount)}`
}

function orderPaidTemplate(data: Record<string, string>): MailTemplate {
  const orderId = data.orderId ?? ''
  const eventTitle = data.eventTitle ?? ''
  const eventDate = data.eventDate ?? ''
  const eventTime = data.eventTime ?? ''
  const location = data.location ?? ''
  const ticketCount = parseInt(data.ticketCount ?? '1', 10)
  const url = appUrl()

  const subject = eventTitle
    ? `Ваши билеты — «${eventTitle}»`
    : 'Заказ оплачен — ваши билеты готовы'

  const details: WalkDetails = {
    title: eventTitle,
    dateTimeLine: [eventDate, eventTime].filter(Boolean).join(', '),
    location,
    ticketCount,
  }
  const info = eventTitle ? ticketInfoParts(data) : { html: [], text: '' }

  const detailsRow = eventTitle
    ? walkDetailsRow(details)
    : rowBody(`Вы приобрели ${ticketCount} ${ticketPlural(ticketCount)}. Билеты доступны в личном кабинете.`)

  return {
    subject,
    html: emailHtml([
      rowHero('Заказ оплачен', esc(eventTitle) || 'Ваши билеты готовы'),
      detailsRow,
      ...info.html,
      rowButton(`${url}/tickets`, 'Смотреть билеты'),
      rowNote(`Заказ: ${orderId}`, 0, 8),
    ]),
    text: eventTitle
      ? `Ваш заказ оплачен.\n\n${walkDetailsText(details)}${info.text}\n\nСмотреть билеты: ${url}/tickets`
      : `Ваш заказ ${orderId} оплачен. Вы приобрели ${ticketCount} ${ticketPlural(ticketCount)}.\n\nСмотреть билеты: ${url}/tickets`,
  }
}

function daysPlural(n: number): string {
  if (n % 100 >= 11 && n % 100 <= 14) return 'дней'
  const r = n % 10
  if (r === 1) return 'день'
  if (r >= 2 && r <= 4) return 'дня'
  return 'дней'
}

function daysLeftLine(daysLeft: number): string {
  return daysLeft <= 1 ? 'Прогулка завтра.' : `Прогулка уже через ${daysLeft} ${daysPlural(daysLeft)}.`
}

function walkReminderTemplate(data: Record<string, string>): MailTemplate {
  const orderId = data.orderId ?? ''
  const eventTitle = data.eventTitle ?? ''
  const location = (data.location ?? '').trim()
  const startsAt = new Date(data.startsAt ?? '')
  const ticketCount = parseInt(data.ticketCount ?? '1', 10)
  const daysLeft = parseInt(data.daysLeft ?? '1', 10)
  const url = appUrl()

  const subject = `Напоминание: «${eventTitle}» — ${formatMoscowLongDate(startsAt)}${location ? `, ${location}` : ''}`
  const details: WalkDetails = {
    title: eventTitle,
    dateTimeLine: `${formatMoscowDayMonth(startsAt)}, ${formatMoscowTime(startsAt)}`,
    location,
    ticketCount,
  }
  const info = ticketInfoParts(data)
  const line = daysLeftLine(daysLeft)

  return {
    subject,
    html: emailHtml([
      rowHero('Напоминание о прогулке', esc(line)),
      walkDetailsRow(details),
      ...info.html,
      rowButton(`${url}/tickets`, 'Смотреть билеты'),
      rowNote(`Заказ: ${esc(orderId)}`, 0, 8),
    ]),
    text: `Напоминание о прогулке\n${line}\n\n${walkDetailsText(details)}${info.text}\n\nСмотреть билеты: ${url}/tickets\n\nЗаказ: ${orderId}`,
  }
}

function loginCodeTemplate(data: Record<string, string>): MailTemplate {
  const code = data.code ?? ''
  const codeRow = `
          <tr><td style="padding-top: 64px; padding-bottom: 8px;">
            <p style="margin: 0; font-family: 'Montserrat', Arial, sans-serif; font-weight: 600; font-size: 56px; line-height: 1; letter-spacing: 0.15em; color: #26241f;">${code}</p>
          </td></tr>`
  return {
    subject: `Код для входа: ${code}`,
    html: emailHtml([
      rowHero('Код для входа', 'Введите этот код на странице входа'),
      codeRow,
      rowNote('Код действует 5 минут. Если вы не запрашивали код — просто проигнорируйте это письмо.', 0),
    ]),
    text: `Код для входа: ${code}\n\nКод действует 5 минут.\n\nЕсли вы не запрашивали код, просто игнорируйте это письмо.`,
  }
}

function contactRequestTemplate(data: Record<string, string>): MailTemplate {
  const { label, name, email, message } = data
  return {
    subject: `${name} — ${label}`,
    // Line breaks matter: a BirdID application is one «question / answer» block per line pair.
    html: `<p><b>Имя:</b> ${esc(name)}</p><p><b>Почта:</b> ${esc(email)}</p><p><b>Комментарий:</b> ${esc(message).replace(/\r?\n/g, '<br>')}</p>`,
    text: `Имя: ${name}\nПочта: ${email}\nКомментарий: ${message}`,
  }
}

/** Sent to the old AND new alert recipients, so a list change can never go unnoticed. */
function alertRecipientsChangedTemplate(data: Record<string, string>): MailTemplate {
  const oldList = (data.oldList ?? '').split('\n').filter(Boolean)
  const newList = (data.newList ?? '').split('\n').filter(Boolean)
  const actorName = data.actorName ?? ''
  const changedAt = new Date(data.changedAt ?? '')
  const when = `${formatMoscowDayMonth(changedAt)}, ${formatMoscowTime(changedAt)} (МСК)`
  const htmlList = (list: string[]) => list.map(esc).join('<br>')

  return {
    subject: 'Получатели алертов изменены',
    html: emailHtml([
      rowHero('Получатели алертов изменены', `Изменил: ${esc(actorName)}`),
      rowSection('Было', htmlList(oldList)),
      rowSection('Стало', htmlList(newList)),
      rowNote(`${esc(when)}. Если вы не ожидали этого изменения — сообщите разработчикам.`, 32),
    ]),
    text: `Получатели писем об ошибках изменены.\n\nИзменил: ${actorName}\nКогда: ${when}\n\nБыло:\n${oldList.join('\n')}\n\nСтало:\n${newList.join('\n')}\n\nЕсли вы не ожидали этого изменения — сообщите разработчикам.`,
  }
}

type DigestItem = { id: string; issue: string; createdAt: string }

// The «Заказ abc12345: …» short id used elsewhere in emails and Robokassa descriptions
const ORDER_SHORT_ID_LENGTH = 8

/** Daily list of payment issues nobody has resolved yet (lib/jobs/sendOpenIssuesDigest.ts). No buyer data. */
function openIssuesDigestTemplate(data: Record<string, string>): MailTemplate {
  const origin = appUrl().replace(/^https?:\/\//, '')
  const total = Number(data.total ?? 0)
  const items = JSON.parse(data.items ?? '[]') as DigestItem[]
  const ordersUrl = `${appUrl()}${ROUTES.admin.orders}`
  const counted = pluralRu(total, ['заказ', 'заказа', 'заказов'])
  const more = total - items.length

  const lines = items.map(item => {
    const created = new Date(item.createdAt)
    return {
      ref: `${makeSupportReference(item.id)} · ${item.id.slice(0, ORDER_SHORT_ID_LENGTH)}`,
      issue: item.issue,
      created: `Заказ создан ${formatMoscowDayMonth(created)}, ${formatMoscowTime(created)} (МСК)`,
      link: `${ordersUrl}/${item.id}`,
    }
  })
  const moreText = more > 0 ? `и ещё ${more} — весь список: ${ordersUrl}` : ''

  return {
    subject: `[${origin}] Требуют проверки: ${counted}`,
    html: emailHtml([
      rowHero('Требуют проверки', `${esc(counted)} с проблемой оплаты больше суток`),
      ...lines.map(l => rowSection(
        esc(l.ref),
        `${esc(l.issue)}<br>${esc(l.created)}<br><a href="${esc(l.link)}" style="color: #3f4fa6;">${esc(l.link)}</a>`,
      )),
      ...(moreText ? [rowBody(`и ещё ${more} — <a href="${esc(ordersUrl)}" style="color: #3f4fa6;">${esc(ordersUrl)}</a>`, 32)] : []),
      rowNote('Откройте каждый заказ, разберитесь и отметьте проблему решённой — тогда он пропадёт из этого письма.', 32),
    ]),
    text: [
      `Требуют проверки: ${counted} с проблемой оплаты больше суток.`,
      ...lines.map(l => `\n${l.ref}\n${l.issue}\n${l.created}\n${l.link}`),
      moreText ? `\n${moreText}` : '',
      '\nОткройте каждый заказ, разберитесь и отметьте проблему решённой — тогда он пропадёт из этого письма.',
    ].filter(Boolean).join('\n'),
  }
}

/** Sent from the «Алерты» page to check the alert-email path. Must not look like a real error alert. */
function alertTestTemplate(data: Record<string, string>): MailTemplate {
  const origin = (process.env.APP_URL ?? 'localhost').replace(/^https?:\/\//, '').replace(/\/$/, '')
  const actorName = data.actorName ?? ''
  const sentAt = new Date(data.time ?? '')
  const when = `${formatMoscowDayMonth(sentAt)}, ${formatMoscowTime(sentAt)} (МСК)`
  const message = (name: string) =>
    `Это тестовое письмо. Его отправил ${name} со страницы «Алерты» ${when}. ` +
    'Если вы его получили, письма об ошибках работают. Ничего делать не нужно.'

  return {
    subject: `[${origin}] ТЕСТ: проверка писем об ошибках`,
    html: emailHtml([
      rowHero('Проверка писем об ошибках', 'Тестовое письмо'),
      rowBody(message(esc(actorName))),
    ]),
    text: message(actorName),
  }
}

function errorAlertTemplate(data: Record<string, string>): MailTemplate {
  const { scope = 'unknown', msg = '', time = '', detail = '' } = data
  const origin = (process.env.APP_URL ?? 'localhost').replace(/^https?:\/\//, '').replace(/\/$/, '')
  const subject = `[${origin}] error in ${scope}: ${msg.slice(0, 60)}`
  const lines = [`time:  ${time}`, `scope: ${scope}`, ``, msg, detail].filter(Boolean).join('\n')
  return {
    subject,
    html: `<pre style="font-family:monospace;font-size:13px;white-space:pre-wrap;color:#333">${esc(lines)}</pre>`,
    text: lines,
  }
}

const FALLBACK_EMAIL = 'birdwatching@mail.ru'
const FALLBACK_EMAIL_LINK = `<a href="mailto:${FALLBACK_EMAIL}" style="color: #806870; text-decoration: underline;">${FALLBACK_EMAIL}</a>`
const DEFAULT_CONFIRMATION_BODY = 'Мы свяжемся с вами по этой почте в течение 24 часов.'
const DEFAULT_CONFIRMATION_NOTE = `Если мы не связались — напишите нам: ${FALLBACK_EMAIL}`

/**
 * `body` and `note` are optional overrides of the main sentence and the footer: a BirdID waitlist
 * application is answered when the next intake opens, not within 24 hours.
 */
function contactConfirmationTemplate(data: Record<string, string>): MailTemplate {
  const label = data.label ?? ''
  const expeditionTitle = data.expeditionTitle ?? ''
  const body = data.body ?? DEFAULT_CONFIRMATION_BODY
  const note = data.note ?? DEFAULT_CONFIRMATION_NOTE

  const subject = expeditionTitle
    ? `Ваша заявка принята — «${expeditionTitle}»`
    : `Ваша заявка принята — ${label}`

  return {
    subject,
    html: emailHtml([
      rowHero('Ваша заявка принята', esc(expeditionTitle || label)),
      rowBody(esc(body)),
      // The address in the footer stays a link, whatever the footer says.
      rowNote(esc(note).replace(FALLBACK_EMAIL, FALLBACK_EMAIL_LINK), 8),
    ]),
    text: `Ваша заявка принята.\n\n${expeditionTitle || label}\n\n${body}\n\n${note}`,
  }
}

// ── Dispatch ───────────────────────────────────────────────────────────────

function buildTemplate(kind: MailKind, data: Record<string, string>): MailTemplate {
  switch (kind) {
    case 'welcome':           return welcomeTemplate(data)
    case 'password-reset':    return passwordResetTemplate(data)
    case 'order-paid':        return orderPaidTemplate(data)
    case 'walk-reminder':     return walkReminderTemplate(data)
    case 'login-code':        return loginCodeTemplate(data)
    case 'contact-request':   return contactRequestTemplate(data)
    case 'contact-confirmation': return contactConfirmationTemplate(data)
    case 'error-alert':       return errorAlertTemplate(data)
    case 'alert-recipients-changed': return alertRecipientsChangedTemplate(data)
    case 'alert-test':        return alertTestTemplate(data)
    case 'open-issues-digest': return openIssuesDigestTemplate(data)
  }
}

type MailArgs = {
  to: string | string[]
  kind: MailKind
  data: Record<string, string>
}

// ── Failure logging ────────────────────────────────────────────────────────

const MAIL_LOG_SCOPE = 'mail'
const EMAIL_ADDRESS = /[^\s@<>"'(),;:]+@[^\s@<>"'(),;:]+/g
const REDACTED_EMAIL = '[email]'

let mailLogger: Logger | null = null
let notConfiguredLogged = false

/**
 * Console + BetterStack only. Never the alert sink: an alert email about failing email
 * would loop (alert → sendMail → fail → alert) and could not arrive anyway.
 * Created on first use so LOGTAIL_* env is read at runtime, not at import.
 */
function getMailLogger(): Logger {
  if (!mailLogger) {
    const logtail = createLogtailSink()
    mailLogger = createLogger(MAIL_LOG_SCOPE, { sink: logtail ? composeSinks(defaultSink, logtail) : defaultSink })
  }
  return mailLogger
}

/** Provider error details without the recipient: SES messages can quote the address. */
function describeSendError(err: unknown): LogContext {
  if (!(err instanceof Error)) return { errorName: typeof err, errorMessage: String(err).replace(EMAIL_ADDRESS, REDACTED_EMAIL) }
  const statusCode = (err as Error & { $metadata?: { httpStatusCode?: unknown } }).$metadata?.httpStatusCode
  return {
    errorName: err.name,
    errorMessage: err.message.replace(EMAIL_ADDRESS, REDACTED_EMAIL),
    ...(typeof statusCode === 'number' && { statusCode }),
  }
}

/** Postbox credentials are present on this server (otherwise every send is skipped). */
export const isMailConfigured = (): boolean => Boolean(process.env.POSTBOX_KEY_ID)

/**
 * Sends a mail and reports whether the provider accepted it.
 * Never throws: returns false on provider error or when mail is not configured.
 */
export async function deliverMail(args: MailArgs): Promise<boolean> {
  if (!isMailConfigured()) {
    if (!notConfiguredLogged) {
      notConfiguredLogged = true
      getMailLogger().warn('mail not configured', { kind: args.kind })
    }
    return false
  }

  const fromAddress = process.env.POSTBOX_FROM_ADDRESS || POSTBOX_DEFAULT_FROM_ADDRESS
  const fromName = process.env.POSTBOX_FROM_NAME || POSTBOX_DEFAULT_FROM_NAME
  const toAddresses = Array.isArray(args.to) ? args.to : [args.to]

  try {
    const { subject, html, text } = buildTemplate(args.kind, args.data)
    await sesClient.send(new SendEmailCommand({
      FromEmailAddress: `"${fromName}" <${fromAddress}>`,
      Destination: { ToAddresses: toAddresses },
      Content: {
        Simple: {
          Subject: { Data: subject, Charset: 'UTF-8' },
          Body: {
            Html: { Data: html, Charset: 'UTF-8' },
            Text: { Data: text, Charset: 'UTF-8' },
          },
        },
      },
    }))
    return true
  } catch (err) {
    getMailLogger().error('mail send failed', { kind: args.kind, ...describeSendError(err) })
    return false
  }
}

/** Fire-and-forget send: same as deliverMail, result ignored. */
export async function sendMail(args: MailArgs): Promise<void> {
  await deliverMail(args)
}
