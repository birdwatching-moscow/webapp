import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const { sesClientSendSpy } = vi.hoisted(() => ({ sesClientSendSpy: vi.fn() }))

vi.mock('@aws-sdk/client-sesv2', () => ({
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  SESv2Client: function (this: any) { this.send = sesClientSendSpy },
  SendEmailCommand: function (input: unknown) { return input },
}))

import { deliverMail, isMailConfigured } from '@/lib/mail'

type SesInput = {
  Destination: { ToAddresses: string[] }
  Content: { Simple: { Subject: { Data: string }; Body: { Html: { Data: string }; Text: { Data: string } } } }
}

const DATA = { time: '2026-12-12T09:00:00.000Z', actorName: 'Анна' } // 12:00 Moscow
const RECIPIENT = 'secret.admin@x.ru'

const sent = () => sesClientSendSpy.mock.calls[0][0] as SesInput

beforeEach(() => {
  process.env.POSTBOX_KEY_ID = 'k'
  process.env.POSTBOX_KEY_SECRET = 's'
  process.env.APP_URL = 'https://staging.example.ru'
  sesClientSendSpy.mockReset()
  sesClientSendSpy.mockResolvedValue({})
})

afterEach(() => {
  delete process.env.POSTBOX_KEY_ID
  delete process.env.POSTBOX_KEY_SECRET
  delete process.env.APP_URL
})

describe('alert-test mail (SC-12)', () => {
  it('has a test subject that does not look like a real error alert', async () => {
    await expect(deliverMail({ to: RECIPIENT, kind: 'alert-test', data: DATA })).resolves.toBe(true)
    const subject = sent().Content.Simple.Subject.Data
    expect(subject).toBe('[staging.example.ru] ТЕСТ: проверка писем об ошибках')
    expect(subject).not.toContain('error in')
  })

  it('says it is a test, needs no action, and names who sent it and when (Moscow time)', async () => {
    await deliverMail({ to: RECIPIENT, kind: 'alert-test', data: DATA })
    for (const body of [sent().Content.Simple.Body.Text.Data, sent().Content.Simple.Body.Html.Data]) {
      expect(body).toContain('тестовое письмо')
      expect(body).toContain('Ничего делать не нужно')
      expect(body).toContain('Анна')
      expect(body).toContain('12:00')
    }
  })

  it('escapes the actor name in HTML', async () => {
    await deliverMail({ to: RECIPIENT, kind: 'alert-test', data: { ...DATA, actorName: '<script>x</script>' } })
    const html = sent().Content.Simple.Body.Html.Data
    expect(html).not.toContain('<script>')
    expect(html).toContain('&lt;script&gt;')
  })

  it('does not list the recipient addresses in the body', async () => {
    await deliverMail({ to: [RECIPIENT, 'other@x.ru'], kind: 'alert-test', data: DATA })
    const { Html, Text } = sent().Content.Simple.Body
    for (const body of [Html.Data, Text.Data]) {
      expect(body).not.toContain(RECIPIENT)
      expect(body).not.toContain('other@x.ru')
    }
  })

  it('returns false without POSTBOX_KEY_ID', async () => {
    delete process.env.POSTBOX_KEY_ID
    await expect(deliverMail({ to: RECIPIENT, kind: 'alert-test', data: DATA })).resolves.toBe(false)
    expect(sesClientSendSpy).not.toHaveBeenCalled()
  })
})

describe('isMailConfigured (SC-13)', () => {
  it('is true when POSTBOX_KEY_ID is set', () => {
    expect(isMailConfigured()).toBe(true)
  })

  it.each([[undefined], ['']])('is false when POSTBOX_KEY_ID is %j', (value) => {
    if (value === undefined) delete process.env.POSTBOX_KEY_ID
    else process.env.POSTBOX_KEY_ID = value
    expect(isMailConfigured()).toBe(false)
  })
})
