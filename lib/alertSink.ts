import { type LogRecord, type LogSink } from '@/lib/logger'
import { sendMail } from '@/lib/mail'
import { getAlertRecipients, isAlertRecipientsLoaded, waitForAlertRecipients } from '@/lib/alertRecipients'

const COOLDOWN_MS = 5 * 60 * 1000
/** Right after a restart the saved list is still loading; wait this long for it before using the fallback. */
const RECIPIENTS_WAIT_MS = 3000
const lastSent = new Map<string, number>()

function sendAlert(record: LogRecord, alertTo: string[]): void {
  if (alertTo.length === 0) return

  const errObj = record.err
  let detail = ''
  if (errObj && typeof errObj === 'object' && 'stack' in errObj) {
    detail = String((errObj as { stack: unknown }).stack)
  } else if (errObj !== undefined) {
    detail = JSON.stringify(errObj)
  }

  sendMail({
    to: alertTo.length === 1 ? alertTo[0]! : alertTo,
    kind: 'error-alert',
    data: { scope: record.scope, msg: record.msg, time: record.time, detail },
  }).catch(() => {})
}

/**
 * Emails every error record to the list set on /admin/alerts («Кому приходят письма об ошибках»).
 * Synchronous: never waits for the DB itself. If the saved list has not loaded yet (first error after
 * a restart), the email goes out once it has — or after a few seconds to the ALERT_EMAIL/ADMIN_EMAIL
 * fallback, so an alert is never dropped.
 */
export const alertSink: LogSink = (record, _line) => {
  if (record.level !== 'error') return

  const key = `${record.scope}:${record.msg.slice(0, 60)}`
  const now = Date.now()
  const last = lastSent.get(key)
  if (last !== undefined && now - last < COOLDOWN_MS) return
  lastSent.set(key, now)

  if (isAlertRecipientsLoaded()) {
    sendAlert(record, getAlertRecipients())
    return
  }
  waitForAlertRecipients(RECIPIENTS_WAIT_MS)
    .catch(() => {})
    .then(() => sendAlert(record, getAlertRecipients()))
}
