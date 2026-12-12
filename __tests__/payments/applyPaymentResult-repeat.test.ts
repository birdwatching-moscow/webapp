import { describe, it, expect, vi, beforeEach } from 'vitest'

// mismatch-alert-repeats: one alert email per order and mismatch text, not one per reconcile run.

const { tx, prismaMock, log } = vi.hoisted(() => {
  const txMock = {
    order: { findUnique: vi.fn(), update: vi.fn() },
    orderItem: { findMany: vi.fn() },
    ticket: { createMany: vi.fn(), count: vi.fn() },
    walk: { findMany: vi.fn() },
    $executeRaw: vi.fn(),
  }
  return {
    tx: txMock,
    log: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
    prismaMock: {
      $transaction: vi.fn(async (cb: (t: typeof txMock) => unknown) => cb(txMock)),
      user: { findUnique: vi.fn() },
      orderItem: { findMany: vi.fn() },
    },
  }
})

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))
vi.mock('@/lib/mail', () => ({ sendMail: vi.fn() }))
vi.mock('@/lib/appLogger', () => ({ createAppLogger: () => log }))

import { applyPaymentResult } from '@/lib/payments/applyPaymentResult'

const TEXT_100 = 'Amount mismatch: expected 150000 kopecks, received 100 kopecks'
const ALERT = 'payment amount mismatch for order order-1 — manual review needed'
const REPEAT = 'amount mismatch already flagged for order order-1'
const RESOLUTION_KEYS = ['paymentIssueResolvedAt', 'paymentIssueResolvedById', 'paymentIssueResolution']

const order = (overrides: Record<string, unknown> = {}) => ({
  id: 'order-1',
  userId: 'user-1',
  status: 'AWAITING_PAYMENT',
  totalKopecks: 150000,
  yooKassaPaymentId: 'pay-1',
  expiresAt: new Date(Date.now() + 60_000),
  paymentIssue: null as string | null,
  ...overrides,
})

const stored = (overrides: Record<string, unknown>) => {
  tx.order.findUnique.mockReset()
  tx.order.findUnique.mockResolvedValueOnce(order(overrides)).mockResolvedValueOnce({ status: 'AWAITING_PAYMENT' })
}

const pay = (amountKopecks: number) =>
  applyPaymentResult({ paymentId: 'pay-1', status: 'succeeded', amountKopecks, orderId: 'order-1' })

const issueWrite = () => tx.order.update.mock.calls.find(([a]) => typeof a.data?.paymentIssue === 'string')?.[0].data as Record<string, unknown>
const mismatchAlerts = () => log.error.mock.calls.filter(([m]) => String(m).startsWith('payment amount mismatch'))

beforeEach(() => {
  vi.clearAllMocks()
  tx.order.update.mockResolvedValue({})
  tx.orderItem.findMany.mockResolvedValue([{ walkId: 'walk-1', quantity: 1, hasBinoculars: null }])
  tx.ticket.createMany.mockResolvedValue({ count: 1 })
  tx.walk.findMany.mockResolvedValue([{ id: 'walk-1', capacity: 10 }])
  tx.ticket.count.mockResolvedValue(5)
  tx.$executeRaw.mockResolvedValue(1)
  prismaMock.user.findUnique.mockResolvedValue({ email: 'buyer@example.com' })
  prismaMock.orderItem.findMany.mockResolvedValue([])
})

describe('first mismatch alerts (SC-1)', () => {
  it('logs one error and flags the order', async () => {
    stored({ paymentIssue: null })
    await expect(pay(100)).resolves.toBe('amount-mismatch')
    expect(mismatchAlerts()).toHaveLength(1)
    expect(mismatchAlerts()[0][0]).toBe(ALERT)
    const data = issueWrite()
    expect(data.paymentIssue).toBe(TEXT_100)
    for (const key of RESOLUTION_KEYS) expect(data[key]).toBeNull()
    expect(log.info).not.toHaveBeenCalledWith(REPEAT, expect.anything())
  })
})

describe('the same mismatch again is not re-alerted (SC-2, SC-4)', () => {
  it.each([
    ['open', {}],
    ['resolved', { paymentIssueResolvedAt: new Date(), paymentIssueResolution: 'Вернули деньги' }],
  ])('%s: no error, one info record, same outcome, resolution kept', async (_label, extra) => {
    stored({ paymentIssue: TEXT_100, ...extra })
    await expect(pay(100)).resolves.toBe('amount-mismatch')

    expect(log.error).not.toHaveBeenCalled()
    expect(log.info).toHaveBeenCalledTimes(1)
    expect(log.info).toHaveBeenCalledWith(REPEAT, {
      orderId: 'order-1', paymentId: 'pay-1', expectedKopecks: 150000, receivedKopecks: 100,
    })
    const data = issueWrite()
    expect(data.paymentIssue).toBe(TEXT_100)
    for (const key of RESOLUTION_KEYS) expect(data).not.toHaveProperty(key)
    expect(tx.ticket.createMany).not.toHaveBeenCalled()
    expect(tx.order.update).not.toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'PAID' }) }))
  })

  it('the repeat record matches no existing alert query', async () => {
    stored({ paymentIssue: TEXT_100 })
    await pay(100)
    const [message] = log.info.mock.calls[0]
    expect(message).not.toMatch(/^payment /)
    expect(message).not.toMatch(/^walk oversold|^webhook/)
  })
})

describe('a changed mismatch alerts again and re-opens (SC-3)', () => {
  it.each([
    ['a different received amount', 'Amount mismatch: expected 150000 kopecks, received 200 kopecks'],
    ['a stored oversell', 'Oversold: walk walk-1 has 11 paid tickets for capacity 10'],
  ])('%s', async (_label, previous) => {
    stored({ paymentIssue: previous, paymentIssueResolvedAt: new Date(), paymentIssueResolution: 'Решено' })
    await pay(100)
    expect(mismatchAlerts()).toHaveLength(1)
    const data = issueWrite()
    for (const key of RESOLUTION_KEYS) expect(data[key]).toBeNull()
  })
})

describe('unchanged paths (SC-7)', () => {
  it('a matching amount settles without any mismatch log', async () => {
    stored({ paymentIssue: null })
    await expect(pay(150000)).resolves.toBe('paid')
    expect(mismatchAlerts()).toHaveLength(0)
    expect(log.info).not.toHaveBeenCalledWith(REPEAT, expect.anything())
  })

  it('an oversell alerts once on the PAID transition and not on already-paid', async () => {
    tx.ticket.count.mockResolvedValue(11)
    stored({ paymentIssue: null })
    await pay(150000)
    const oversold = () => log.error.mock.calls.filter(([m]) => String(m).startsWith('walk oversold'))
    expect(oversold()).toHaveLength(1)

    tx.order.findUnique.mockReset()
    tx.order.findUnique.mockResolvedValueOnce(order({ status: 'PAID' })).mockResolvedValueOnce({ status: 'PAID' })
    await expect(pay(150000)).resolves.toBe('already-paid')
    expect(oversold()).toHaveLength(1)
  })

  it('canceled still marks the order FAILED', async () => {
    stored({ paymentIssue: TEXT_100 })
    await expect(applyPaymentResult({ paymentId: 'pay-1', status: 'canceled', amountKopecks: 100, orderId: 'order-1' })).resolves.toBe('canceled')
    expect(tx.order.update).toHaveBeenCalledWith(expect.objectContaining({ data: { status: 'FAILED' } }))
  })
})
