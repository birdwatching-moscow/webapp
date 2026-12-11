import { type LogSink } from '@/lib/logger'
import { sendMail } from '@/lib/mail'
import { getAlertRecipients } from '@/lib/alertRecipients'

const COOLDOWN_MS = 5 * 60 * 1000
const lastSent = new Map<string, number>()

export const alertSink: LogSink = (record, _line) => {
  if (record.level !== 'error') return

  // Cached admin list → ALERT_EMAIL → ADMIN_EMAIL; synchronous, never waits for the DB.
  const alertTo = getAlertRecipients()
  if (alertTo.length === 0) return

  const key = `${record.scope}:${record.msg.slice(0, 60)}`
  const now = Date.now()
  const last = lastSent.get(key)
  if (last !== undefined && now - last < COOLDOWN_MS) return
  lastSent.set(key, now)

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
