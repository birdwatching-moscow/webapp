import { z } from 'zod'

export const MAX_ALERT_RECIPIENTS = 10
const MAX_EMAIL_LENGTH = 254
const SEPARATORS = /[\n,;]+/
const emailField = z.string().email().max(MAX_EMAIL_LENGTH)

/** Same rule as the server uses; for instant feedback in the admin form. */
export const isValidRecipient = (email: string): boolean => emailField.safeParse(email).success

/**
 * Textarea input → normalized recipient list: split on newline/comma/semicolon,
 * trimmed, lower-cased, empties dropped, duplicates removed (first wins), 1–10 valid emails.
 * Shared by the admin form and the server action.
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
