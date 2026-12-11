import { describe, it, expect, afterEach } from 'vitest'
import { fallbackAlertRecipients } from '@/lib/alertRecipients'
import { ADMIN_EMAIL } from '@/lib/constants'

afterEach(() => {
  delete process.env.ALERT_EMAIL
})

describe('fallbackAlertRecipients (SC3)', () => {
  it('parses ALERT_EMAIL: trimmed, empties dropped', () => {
    process.env.ALERT_EMAIL = ' a@x.ru , ,b@x.ru'
    expect(fallbackAlertRecipients()).toEqual(['a@x.ru', 'b@x.ru'])
  })

  it('uses ADMIN_EMAIL when ALERT_EMAIL is unset or empty', () => {
    expect(fallbackAlertRecipients()).toEqual([ADMIN_EMAIL])
    process.env.ALERT_EMAIL = ' , '
    expect(fallbackAlertRecipients()).toEqual([ADMIN_EMAIL])
  })
})
