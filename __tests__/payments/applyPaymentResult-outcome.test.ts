import { describe, it, expect, vi, beforeEach } from 'vitest'

// SC-B6: applyPaymentResult reports what it did, so the reconciliation job can tell
// "I settled it" from "a webhook beat me" or "amount mismatch, not paid".

const { sendMailMock, prismaMock, tx } = vi.hoisted(() => {
  const txMock = {
    order: { findUnique: vi.fn(), update: vi.fn() },
    ticket: { createMany: vi.fn(), count: vi.fn() },
    orderItem: { findMany: vi.fn() },
    walk: { findMany: vi.fn() },
    $executeRaw: vi.fn(),
  }
  return {
    sendMailMock: vi.fn(),
    tx: txMock,
    prismaMock: {
      $transaction: vi.fn().mockImplementation(async (cb: (t: typeof txMock) => unknown) => cb(txMock)),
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

const order = {
  id: 'order-1',
  userId: 'user-1',
  status: 'AWAITING_PAYMENT',
  totalKopecks: 150000,
  yooKassaPaymentId: 'pay-abc',
}

const input = { paymentId: 'pay-abc', amountKopecks: 150000, orderId: 'order-1' }

beforeEach(() => {
  vi.clearAllMocks()
  tx.order.findUnique.mockReset()
  tx.order.findUnique.mockResolvedValueOnce(order).mockResolvedValueOnce({ status: 'AWAITING_PAYMENT' })
  tx.order.update.mockResolvedValue(order)
  tx.ticket.createMany.mockResolvedValue({ count: 2 })
  tx.orderItem.findMany.mockResolvedValue([{ walkId: 'walk-1', quantity: 2, hasBinoculars: null }])
  tx.$executeRaw.mockResolvedValue(undefined)
  // Oversell check (spec oversell-detection O-1): no walk row → never oversold.
  tx.walk.findMany.mockResolvedValue([])
  tx.ticket.count.mockResolvedValue(0)
  sendMailMock.mockResolvedValue(undefined)
  prismaMock.user.findUnique.mockResolvedValue({ email: 'buyer@example.com' })
  prismaMock.orderItem.findMany.mockResolvedValue([])
})

describe('applyPaymentResult — outcome (SC-B6)', () => {
  it("returns 'paid' when it settles an unpaid order", async () => {
    await expect(applyPaymentResult({ ...input, status: 'succeeded' })).resolves.toBe('paid')
    expect(tx.ticket.createMany).toHaveBeenCalledTimes(1)
  })

  it("returns 'already-paid' and issues nothing when the order is already PAID", async () => {
    tx.order.findUnique.mockReset()
    tx.order.findUnique.mockResolvedValueOnce({ ...order, status: 'PAID' }).mockResolvedValueOnce({ status: 'PAID' })
    await expect(applyPaymentResult({ ...input, status: 'succeeded' })).resolves.toBe('already-paid')
    expect(tx.ticket.createMany).not.toHaveBeenCalled()
    expect(sendMailMock).not.toHaveBeenCalled()
  })

  it("returns 'amount-mismatch' when the provider amount differs", async () => {
    await expect(applyPaymentResult({ ...input, status: 'succeeded', amountKopecks: 100 })).resolves.toBe('amount-mismatch')
    expect(tx.ticket.createMany).not.toHaveBeenCalled()
  })

  it("returns 'canceled' for a canceled payment", async () => {
    await expect(applyPaymentResult({ ...input, status: 'canceled' })).resolves.toBe('canceled')
  })

  it("returns 'pending' for a pending payment", async () => {
    await expect(applyPaymentResult({ ...input, status: 'pending' })).resolves.toBe('pending')
  })

  it("returns 'no-order' when no order matches", async () => {
    tx.order.findUnique.mockReset()
    tx.order.findUnique.mockResolvedValue(null)
    await expect(applyPaymentResult({ ...input, status: 'succeeded' })).resolves.toBe('no-order')
  })
})
