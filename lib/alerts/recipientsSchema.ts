import { z } from 'zod'
import { emailField } from '@/lib/validation/fields'

export const MAX_ALERT_RECIPIENTS = 10
const SEPARATORS = /[\n,;]+/

/**
 * Submitted list → normalized recipient list: split on newline/comma/semicolon,
 * trimmed, lower-cased, empties dropped, duplicates removed (first wins), 1–10 valid emails.
 * Each address uses the same `emailField` rule as sign-in and registration.
 */
export const alertRecipientsSchema = z.string().transform((input, ctx) => {
  const list = [...new Set(input.split(SEPARATORS).map(s => s.trim().toLowerCase()).filter(Boolean))]
  if (list.length === 0) {
    ctx.addIssue({ code: 'custom', message: 'Нужен хотя бы один адрес' })
    return z.NEVER
  }
  if (list.length > MAX_ALERT_RECIPIENTS) {
    ctx.addIssue({ code: 'custom', message: `Не больше ${MAX_ALERT_RECIPIENTS} адресов` })
    return z.NEVER
  }
  const invalid = list.find(email => !emailField.safeParse(email).success)
  if (invalid) {
    ctx.addIssue({ code: 'custom', message: `Некорректный адрес: ${invalid}` })
    return z.NEVER
  }
  return list
})
