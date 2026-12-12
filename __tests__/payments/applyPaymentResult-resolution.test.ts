import { describe, it, expect, vi, beforeEach } from 'vitest'

// SC-17 (resolve-payment-issues): a new or changed paymentIssue re-opens a resolved order;
// re-writing the same text (reconcile job / webhook redelivery) keeps the resolution.

const { tx, prismaMock } = vi.hoisted(() => {
  const txMock = {
    order: { findUnique: vi.fn(), update: vi.fn() },
    orderItem: { findMany: vi.fn() },
    ticket: { createMany: vi.fn(), count: vi.fn() },
    walk: { findMany: vi.fn() },
    $executeRaw: vi.fn(),
  }
  return {
    tx: txMock,
    prismaMock: {
      $transaction: vi.fn(async (cb: (t: typeof txMock) => unknown) => cb(txMock)),
      user: { findUnique: vi.fn() },
      orderItem: { findMany: vi.fn() },
    },
  }
})

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))
vi.mock('@/lib/mail', () => ({ sendMail: vi.fn() }))
vi.mock('@/lib/appLogger', () => ({
  createAppLogger: () => ({ error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() }),
}))

import { applyPaymentResult } from '@/lib/payments/applyPaymentResult'

const MISMATCH_TEXT = 'Amount mismatch: expected 150000 kopecks, received 100 kopecks'
const RESOLUTION_KEYS = ['paymentIssueResolvedAt', 'paymentIssueResolvedById', 'paymentIssueResolution']

const order = (paymentIssue: string | null) => ({
  id: 'order-1',
  userId: 'user-1',
  status: 'AWAITING_PAYMENT',
  totalKopecks: 150000,
  yooKassaPaymentId: 'pay-1',
  expiresAt: new Date(Date.now() + 60_000),
  paymentIssue,
})

const issueWrite = () => {
  const call = tx.order.update.mock.calls.find(([args]) => typeof args.data?.paymentIssue === 'string')
  expect(call, 'a paymentIssue write').toBeDefined()
  return call![0].data as Record<string, unknown>
}

const withStoredIssue = (stored: string | null) => {
  tx.order.findUnique.mockReset()
  tx.order.findUnique.mockResolvedValueOnce(order(stored)).mockResolvedValueOnce({ status: 'AWAITING_PAYMENT' })
}

beforeEach(() => {
  vi.clearAllMocks()
  tx.order.update.mockResolvedValue({})
  tx.orderItem.findMany.mockResolvedValue([{ walkId: 'walk-1', quantity: 1, hasBinoculars: null }])
  tx.ticket.createMany.mockResolvedValue({ count: 1 })
  tx.walk.findMany.mockResolvedValue([{ id: 'walk-1', capacity: 10 }])
  tx.ticket.count.mockResolvedValue(11)
  tx.$executeRaw.mockResolvedValue(1)
  prismaMock.user.findUnique.mockResolvedValue({ email: 'buyer@example.com' })
  prismaMock.orderItem.findMany.mockResolvedValue([])
})

describe('amount mismatch write', () => {
  it('keeps the resolution when the same text is written again', async () => {
    withStoredIssue(MISMATCH_TEXT)
    await applyPaymentResult({ paymentId: 'pay-1', status: 'succeeded', amountKopecks: 100, orderId: 'order-1' })
    const data = issueWrite()
    expect(data.paymentIssue).toBe(MISMATCH_TEXT)
    for (const key of RESOLUTION_KEYS) expect(data).not.toHaveProperty(key)
  })

  it.each([[null], ['Oversold: walk walk-1 has 11 paid tickets for capacity 10']])(
    're-opens (clears the resolution) when the stored text is %j',
    async (stored) => {
      withStoredIssue(stored)
      await applyPaymentResult({ paymentId: 'pay-1', status: 'succeeded', amountKopecks: 100, orderId: 'order-1' })
      const data = issueWrite()
      for (const key of RESOLUTION_KEYS) expect(data[key]).toBeNull()
    },
  )
})

describe('oversell write', () => {
  it('re-opens (clears the resolution) when the order had a different issue before', async () => {
    withStoredIssue(MISMATCH_TEXT)
    await applyPaymentResult({ paymentId: 'pay-1', status: 'succeeded', amountKopecks: 150000, orderId: 'order-1' })
    const data = issueWrite()
    expect(String(data.paymentIssue)).toContain('Oversold')
    for (const key of RESOLUTION_KEYS) expect(data[key]).toBeNull()
  })

  it('clears the resolution columns on a first oversell flag', async () => {
    withStoredIssue(null)
    await applyPaymentResult({ paymentId: 'pay-1', status: 'succeeded', amountKopecks: 150000, orderId: 'order-1' })
    const data = issueWrite()
    for (const key of RESOLUTION_KEYS) expect(data[key]).toBeNull()
  })
})
