import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const { sesClientSendSpy } = vi.hoisted(() => ({ sesClientSendSpy: vi.fn() }))

vi.mock('@aws-sdk/client-sesv2', () => ({
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  SESv2Client: function (this: any) { this.send = sesClientSendSpy },
  SendEmailCommand: function (input: unknown) { return input },
}))

import { deliverMail } from '@/lib/mail'
import { makeSupportReference } from '@/utils/supportReference'

type SesInput = {
  Content: { Simple: { Subject: { Data: string }; Body: { Html: { Data: string }; Text: { Data: string } } } }
}

const ID_1 = '3f2b8c1e-aaaa-4bbb-8ccc-1234567890ab'
const ID_2 = '00000000-0000-4000-8000-00000000beef'
const ITEMS = [
  { id: ID_1, issue: 'Amount mismatch: expected 150000 kopecks, received 100 kopecks', createdAt: '2026-12-10T09:00:00.000Z' }, // 12:00 МСК
  { id: ID_2, issue: 'Oversold: walk walk-1 has 11 paid tickets for capacity 10', createdAt: '2026-12-09T15:30:00.000Z' },
]

const send = (total: number, items = ITEMS) =>
  deliverMail({
    to: 'admin@x.ru',
    kind: 'open-issues-digest',
    data: { total: String(total), now: '2026-12-12T06:00:00.000Z', items: JSON.stringify(items) },
  })

const sent = () => sesClientSendSpy.mock.calls.at(-1)![0] as SesInput
const bodies = () => [sent().Content.Simple.Body.Html.Data, sent().Content.Simple.Body.Text.Data]

beforeEach(() => {
  process.env.POSTBOX_KEY_ID = 'k'
  process.env.POSTBOX_KEY_SECRET = 's'
  process.env.APP_URL = 'https://staging.example.ru/'
  sesClientSendSpy.mockReset()
  sesClientSendSpy.mockResolvedValue({})
})

afterEach(() => {
  delete process.env.POSTBOX_KEY_ID
  delete process.env.POSTBOX_KEY_SECRET
  delete process.env.APP_URL
})

describe('open-issues-digest subject (SC-6)', () => {
  it.each([[1, 'заказ'], [2, 'заказа'], [5, 'заказов'], [11, 'заказов'], [21, 'заказ']])('%i → «%s»', async (total, word) => {
    await expect(send(total)).resolves.toBe(true)
    expect(sent().Content.Simple.Subject.Data).toBe(`[staging.example.ru] Требуют проверки: ${total} ${word}`)
  })
})

describe('open-issues-digest body (SC-5, SC-7)', () => {
  it('lists each order with its BW code, issue, creation time (МСК) and link', async () => {
    await send(2)
    for (const body of bodies()) {
      for (const item of ITEMS) {
        expect(body).toContain(makeSupportReference(item.id))
        expect(body).toContain(item.issue)
        expect(body).toContain(`https://staging.example.ru/admin/orders/${item.id}`)
      }
      expect(body).toContain('12:00')
      expect(body).not.toContain('ru//admin')
    }
  })

  it('says how many more there are beyond the list, with a link to «Покупки»', async () => {
    await send(25)
    for (const body of bodies()) {
      expect(body).toContain('и ещё 23')
      expect(body).toContain('https://staging.example.ru/admin/orders')
    }
  })
})

describe('open-issues-digest privacy (SC-8)', () => {
  it('escapes the stored issue text in HTML', async () => {
    await send(1, [{ ...ITEMS[0], issue: '<script>alert(1)</script>' }])
    const html = sent().Content.Simple.Body.Html.Data
    expect(html).not.toContain('<script>')
    expect(html).toContain('&lt;script&gt;')
  })
})
