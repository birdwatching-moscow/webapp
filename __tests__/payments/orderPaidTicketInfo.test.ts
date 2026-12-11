import { describe, it, expect, vi, beforeEach } from 'vitest'

const { sendMailMock, prismaMock, tx } = vi.hoisted(() => {
  const tx = {
    order: { findUnique: vi.fn(), update: vi.fn() },
    ticket: { createMany: vi.fn() },
    orderItem: { findMany: vi.fn() },
    // Oversell check (spec oversell-detection O-1): no walk row → never oversold.
    walk: { findMany: vi.fn().mockResolvedValue([]) },
    $executeRaw: vi.fn(),
  }
  return {
    tx,
    sendMailMock: vi.fn(),
    prismaMock: {
      $transaction: vi.fn(async (cb: (t: typeof tx) => unknown) => cb(tx)),
      user: { findUnique: vi.fn() },
      orderItem: { findMany: vi.fn() },
    },
  }
})

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))
vi.mock('@/lib/mail', () => ({ sendMail: sendMailMock }))
vi.mock('@/lib/appLogger', () => ({
  createAppLogger: () => ({ error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() }),
}))

import { applyPaymentResult } from '@/lib/payments/applyPaymentResult'

const TICKET_INFO = {
  ticketDateTime: '14 декабря · 10:00',
  meetingPoint: 'У входа',
  directions: 'Метро',
  accompaniment: 'Гид',
  importantInfo: 'Сапоги',
}

const walk = (overrides: Record<string, unknown> = {}) => ({
  title: 'Утки',
  startsAt: new Date('2026-12-14T07:00:00Z'),
  location: 'Парк',
  ...TICKET_INFO,
  ...overrides,
})

beforeEach(() => {
  vi.clearAllMocks()
  tx.order.findUnique.mockResolvedValue({ id: 'order-1', userId: 'user-1', status: 'AWAITING_PAYMENT', totalKopecks: 1000 })
  tx.order.update.mockResolvedValue({})
  tx.orderItem.findMany.mockResolvedValue([{ walkId: 'w1', quantity: 1, hasBinoculars: null }])
  tx.ticket.createMany.mockResolvedValue({ count: 1 })
  tx.$executeRaw.mockResolvedValue(undefined)
  prismaMock.user.findUnique.mockResolvedValue({ email: 'buyer@example.com' })
  sendMailMock.mockResolvedValue(undefined)
})

const pay = () => applyPaymentResult({ paymentId: 'pay-1', status: 'succeeded', amountKopecks: 1000 })

describe('order-paid mail data — ticket info (SC12, SC14)', () => {
  it('selects the ticket-info fields from the walk', async () => {
    prismaMock.orderItem.findMany.mockResolvedValue([{ quantity: 1, walk: walk() }])
    await pay()
    const args = prismaMock.orderItem.findMany.mock.calls[0][0] as { select: { walk: { select: Record<string, boolean> } } }
    expect(args.select.walk.select).toMatchObject({
      ticketDateTime: true, meetingPoint: true, directions: true, accompaniment: true, importantInfo: true,
    })
  })

  it('passes all ticket-info fields for a single-walk order', async () => {
    prismaMock.orderItem.findMany.mockResolvedValue([{ quantity: 2, walk: walk() }])
    await pay()
    expect(sendMailMock).toHaveBeenCalledWith(expect.objectContaining({
      kind: 'order-paid',
      data: expect.objectContaining(TICKET_INFO),
    }))
  })

  it('passes empty strings for null ticket-info fields', async () => {
    prismaMock.orderItem.findMany.mockResolvedValue([{ quantity: 1, walk: walk({ directions: null }) }])
    await pay()
    const data = sendMailMock.mock.calls[0][0].data as Record<string, string>
    expect(data.directions ?? '').toBe('')
    expect(data.meetingPoint).toBe('У входа')
  })

  it('passes no ticket-info fields for a multi-walk order', async () => {
    prismaMock.orderItem.findMany.mockResolvedValue([
      { quantity: 1, walk: walk() },
      { quantity: 1, walk: walk({ title: 'Совы' }) },
    ])
    await pay()
    const data = sendMailMock.mock.calls[0][0].data as Record<string, string>
    for (const key of Object.keys(TICKET_INFO)) expect(data[key]).toBeUndefined()
  })
})
