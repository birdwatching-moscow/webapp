import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const { sesClientSendSpy } = vi.hoisted(() => ({ sesClientSendSpy: vi.fn() }))

vi.mock('@aws-sdk/client-sesv2', () => ({
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  SESv2Client: function (this: any) { this.send = sesClientSendSpy },
  SendEmailCommand: function (input: unknown) { return input },
}))

import { sendMail } from '@/lib/mail'

type SesInput = {
  Destination: { ToAddresses: string[] }
  Content: { Simple: { Subject: { Data: string }; Body: { Html: { Data: string }; Text: { Data: string } } } }
}

const DATA = {
  oldList: 'old1@x.ru\nold2@x.ru',
  newList: 'new@x.ru',
  actorName: 'Анна',
  changedAt: '2026-12-11T15:30:00.000Z', // 18:30 Moscow
}

beforeEach(() => {
  process.env.POSTBOX_KEY_ID = 'k'
  process.env.POSTBOX_KEY_SECRET = 's'
  sesClientSendSpy.mockReset()
  sesClientSendSpy.mockResolvedValue({})
})

afterEach(() => {
  delete process.env.POSTBOX_KEY_ID
  delete process.env.POSTBOX_KEY_SECRET
})

const sent = () => sesClientSendSpy.mock.calls[0][0] as SesInput

describe('alert-recipients-changed email (SC27)', () => {
  it('has the subject «Получатели алертов изменены» and lists both lists, the actor and Moscow time', async () => {
    await sendMail({ to: ['old1@x.ru', 'new@x.ru'], kind: 'alert-recipients-changed', data: DATA })
    const { Subject, Body } = sent().Content.Simple
    expect(Subject.Data).toBe('Получатели алертов изменены')
    for (const body of [Body.Html.Data, Body.Text.Data]) {
      expect(body).toContain('old1@x.ru')
      expect(body).toContain('old2@x.ru')
      expect(body).toContain('new@x.ru')
      expect(body).toContain('Анна')
      expect(body).toContain('18:30')
      expect(body).toContain('11 декабря')
    }
  })

  it('SC20: escapes the actor name in HTML', async () => {
    await sendMail({ to: 'a@x.ru', kind: 'alert-recipients-changed', data: { ...DATA, actorName: '<script>x</script>' } })
    const html = sent().Content.Simple.Body.Html.Data
    expect(html).not.toContain('<script>x</script>')
    expect(html).toContain('&lt;script&gt;')
  })
})
