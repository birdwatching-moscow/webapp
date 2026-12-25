import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// birdid-application-form SC5: line breaks in a request message survive in the team email's HTML.

const { sesClientSendSpy } = vi.hoisted(() => ({ sesClientSendSpy: vi.fn() }))

vi.mock('@aws-sdk/client-sesv2', () => ({
  SESv2Client: function (this: { send: unknown }) { this.send = sesClientSendSpy },
  SendEmailCommand: function (input: unknown) { return input },
}))

import { sendMail } from '@/lib/mail'

type SesInput = {
  Content: { Simple: { Subject: { Data: string }; Body: { Html: { Data: string }; Text: { Data: string } } } }
}

const sent = (): SesInput => sesClientSendSpy.mock.calls[0][0] as SesInput

const sendContactRequest = (message: string) =>
  sendMail({
    to: 'team@example.com',
    kind: 'contact-request',
    data: { label: 'Заявка на BirdID', name: 'Анна', email: 'anna@example.com', message },
  })

beforeEach(() => {
  process.env.POSTBOX_KEY_ID = 'test-key-id'
  process.env.POSTBOX_KEY_SECRET = 'test-key-secret'
  sesClientSendSpy.mockReset()
  sesClientSendSpy.mockResolvedValue({})
})

afterEach(() => {
  delete process.env.POSTBOX_KEY_ID
  delete process.env.POSTBOX_KEY_SECRET
})

describe('contact-request email — line breaks (SC5)', () => {
  it('turns each line break into <br> in the HTML part', async () => {
    await sendContactRequest('ФИО\nАнна\n\nГород\nМосква')
    expect(sent().Content.Simple.Body.Html.Data).toContain('ФИО<br>Анна<br><br>Город<br>Москва')
  })

  it('still escapes HTML in the message', async () => {
    await sendContactRequest('a\n<script>alert(1)</script>')
    const html = sent().Content.Simple.Body.Html.Data
    expect(html).not.toContain('<script>')
    expect(html).toContain('a<br>&lt;script&gt;')
  })
})
