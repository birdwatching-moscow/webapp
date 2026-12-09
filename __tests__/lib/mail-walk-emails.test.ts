import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const { sesClientSendSpy } = vi.hoisted(() => ({ sesClientSendSpy: vi.fn() }))

vi.mock('@aws-sdk/client-sesv2', () => ({
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  SESv2Client: function (this: any) { this.send = sesClientSendSpy },
  SendEmailCommand: function (input: unknown) { return input },
}))

import { sendMail, deliverMail } from '@/lib/mail'

type SesInput = {
  Content: { Simple: { Subject: { Data: string }; Body: { Html: { Data: string }; Text: { Data: string } } } }
}

const TICKET_INFO = {
  ticketDateTime: '14 декабря · 10:00–13:00',
  meetingPoint: 'У входа [на карте](https://maps.example/x)',
  directions: 'Метро Сокольники, выход 1',
  accompaniment: 'Гид — Алексей',
  importantInfo: 'Тёплая одежда',
}
const HEADINGS = ['Дата и время', 'Место встречи', 'Как добраться', 'Сопровождение', 'Важная информация']

const ORDER_PAID_BASE = {
  orderId: 'order-1',
  eventTitle: 'Утиная прогулка',
  eventDate: '14 декабря',
  eventTime: '10:00',
  location: 'Парк Сокольники',
  ticketCount: '2',
}

const REMINDER_BASE = {
  orderId: 'order-1',
  eventTitle: 'Утиная прогулка',
  startsAt: '2026-12-14T07:00:00.000Z', // 10:00 Moscow, Monday
  location: 'Парк Сокольники',
  ticketCount: '3',
  daysLeft: '1',
}

function lastMail(): { subject: string; html: string; text: string } {
  const input = sesClientSendSpy.mock.calls.at(-1)![0] as SesInput
  return {
    subject: input.Content.Simple.Subject.Data,
    html: input.Content.Simple.Body.Html.Data,
    text: input.Content.Simple.Body.Text.Data,
  }
}

function expectInOrder(haystack: string, needles: string[]) {
  let pos = -1
  for (const n of needles) {
    const idx = haystack.indexOf(n, pos + 1)
    expect(idx, `"${n}" should appear after position ${pos}`).toBeGreaterThan(pos)
    pos = idx
  }
}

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

describe('order-paid with ticket info (SC12)', () => {
  it('contains all five ticket-info sections in order plus the existing content', async () => {
    await sendMail({ to: 'a@b.ru', kind: 'order-paid', data: { ...ORDER_PAID_BASE, ...TICKET_INFO } })
    const { html, text } = lastMail()

    for (const body of [html, text]) {
      expectInOrder(body, HEADINGS)
      expect(body).toContain('Утиная прогулка')
      expect(body).toContain('14 декабря')
      expect(body).toContain('Парк Сокольники')
      expect(body).toContain('2 билета')
      expect(body).toContain('Метро Сокольники, выход 1')
      expect(body).toContain('Тёплая одежда')
    }
    expect(html).toContain('Смотреть билеты')
    expect(html).toContain('Заказ: order-1')
    expect(html).toContain('<a href="https://maps.example/x">на карте</a>')
    expect(text).toContain('на карте (https://maps.example/x)')
  })
})

describe('order-paid empty ticket info (SC13)', () => {
  it('omits empty / whitespace-only fields together with their heading', async () => {
    await sendMail({
      to: 'a@b.ru',
      kind: 'order-paid',
      data: { ...ORDER_PAID_BASE, ...TICKET_INFO, directions: '   ', accompaniment: '' },
    })
    const { html, text } = lastMail()
    for (const body of [html, text]) {
      expect(body).not.toContain('Как добраться')
      expect(body).not.toContain('Сопровождение')
      expect(body).toContain('Место встречи')
    }
  })

  it('with all five empty, the email equals the one without ticket-info keys', async () => {
    await sendMail({ to: 'a@b.ru', kind: 'order-paid', data: ORDER_PAID_BASE })
    const without = lastMail()
    await sendMail({
      to: 'a@b.ru',
      kind: 'order-paid',
      data: { ...ORDER_PAID_BASE, ticketDateTime: '', meetingPoint: ' ', directions: '', accompaniment: '', importantInfo: '' },
    })
    expect(lastMail()).toEqual(without)
    for (const h of HEADINGS) expect(without.html).not.toContain(h)
  })
})

describe('walk-reminder subject (SC15)', () => {
  it('has «Напоминание», title, weekday, date with year and location', async () => {
    await sendMail({ to: 'a@b.ru', kind: 'walk-reminder', data: REMINDER_BASE })
    expect(lastMail().subject).toBe('Напоминание: «Утиная прогулка» — понедельник, 14 декабря 2026, Парк Сокольники')
  })

  it('uses the Moscow calendar date, not UTC', async () => {
    await sendMail({ to: 'a@b.ru', kind: 'walk-reminder', data: { ...REMINDER_BASE, startsAt: '2026-12-14T22:30:00.000Z' } })
    expect(lastMail().subject).toBe('Напоминание: «Утиная прогулка» — вторник, 15 декабря 2026, Парк Сокольники')
  })

  it('omits the location part when location is empty', async () => {
    await sendMail({ to: 'a@b.ru', kind: 'walk-reminder', data: { ...REMINDER_BASE, location: '' } })
    expect(lastMail().subject).toBe('Напоминание: «Утиная прогулка» — понедельник, 14 декабря 2026')
  })
})

describe('walk-reminder body (SC16)', () => {
  it.each([
    ['0', 'Прогулка сегодня.'],
    ['1', 'Прогулка завтра.'],
    ['2', 'Прогулка уже через 2 дня.'],
    ['4', 'Прогулка уже через 4 дня.'],
    ['5', 'Прогулка уже через 5 дней.'],
  ])('daysLeft=%s → "%s"', async (daysLeft, line) => {
    await sendMail({ to: 'a@b.ru', kind: 'walk-reminder', data: { ...REMINDER_BASE, daysLeft } })
    const { html, text } = lastMail()
    expect(html).toContain('Напоминание о прогулке')
    expect(html).toContain(line)
    expect(text).toContain(line)
  })
})

describe('walk-reminder content (SC17)', () => {
  it('contains purchase-email content and all ticket-info sections', async () => {
    await sendMail({ to: 'a@b.ru', kind: 'walk-reminder', data: { ...REMINDER_BASE, ...TICKET_INFO } })
    const { html, text } = lastMail()
    for (const body of [html, text]) {
      expect(body).toContain('Утиная прогулка')
      expect(body).toContain('14 декабря')
      expect(body).toContain('10:00')
      expect(body).toContain('Парк Сокольники')
      expect(body).toContain('3 билета')
      expectInOrder(body, HEADINGS)
    }
    expect(html).toContain('/tickets')
    expect(html).toContain('Смотреть билеты')
    expect(html).toContain('Заказ: order-1')
  })

  it('omits empty ticket-info fields but is still sent', async () => {
    await sendMail({ to: 'a@b.ru', kind: 'walk-reminder', data: REMINDER_BASE })
    expect(sesClientSendSpy).toHaveBeenCalledTimes(1)
    const { html } = lastMail()
    for (const h of HEADINGS) expect(html).not.toContain(h)
  })

  it('escapes HTML in the title', async () => {
    await sendMail({ to: 'a@b.ru', kind: 'walk-reminder', data: { ...REMINDER_BASE, eventTitle: '<b>X</b>' } })
    expect(lastMail().html).not.toContain('<b>X</b>')
  })
})

describe('deliverMail (SC36)', () => {
  it('returns true when the provider accepts the message', async () => {
    await expect(deliverMail({ to: 'a@b.ru', kind: 'walk-reminder', data: REMINDER_BASE })).resolves.toBe(true)
  })

  it('returns false and does not throw when the provider rejects', async () => {
    sesClientSendSpy.mockRejectedValueOnce(new Error('boom'))
    await expect(deliverMail({ to: 'a@b.ru', kind: 'walk-reminder', data: REMINDER_BASE })).resolves.toBe(false)
  })

  it('returns false without sending when POSTBOX_KEY_ID is unset', async () => {
    delete process.env.POSTBOX_KEY_ID
    await expect(deliverMail({ to: 'a@b.ru', kind: 'walk-reminder', data: REMINDER_BASE })).resolves.toBe(false)
    expect(sesClientSendSpy).not.toHaveBeenCalled()
  })

  it('sendMail still resolves to undefined', async () => {
    await expect(sendMail({ to: 'a@b.ru', kind: 'welcome', data: { name: 'Аня' } })).resolves.toBeUndefined()
  })
})
