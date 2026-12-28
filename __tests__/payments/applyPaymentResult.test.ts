import { describe, it, expect, vi, beforeEach } from 'vitest'

const { sendMailMock, prismaMock } = vi.hoisted(() => {
  const txMock = {
    order: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    ticket: {
      createMany: vi.fn(),
      count: vi.fn(),
    },
    orderItem: {
      findMany: vi.fn(),
    },
    walk: {
      findMany: vi.fn(),
    },
    $executeRaw: vi.fn(),
  }
  return {
    sendMailMock: vi.fn(),
    prismaMock: {
      $transaction: vi.fn().mockImplementation(async (cb: (tx: typeof txMock) => unknown) => cb(txMock)),
      user: {
        findUnique: vi.fn(),
      },
      orderItem: {
        findMany: vi.fn(),
      },
      _tx: txMock,
    },
  }
})

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))
vi.mock('@/lib/mail', () => ({ sendMail: sendMailMock }))

const { logErrorMock } = vi.hoisted(() => ({ logErrorMock: vi.fn() }))
vi.mock('@/lib/appLogger', () => ({
  createAppLogger: () => ({ error: logErrorMock, warn: vi.fn(), info: vi.fn(), debug: vi.fn() }),
}))

import { applyPaymentResult } from '@/lib/payments/applyPaymentResult'

const tx = ((prismaMock as unknown as { _tx: unknown })._tx) as {
  order: { findUnique: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> }
  ticket: { createMany: ReturnType<typeof vi.fn>; count: ReturnType<typeof vi.fn> }
  orderItem: { findMany: ReturnType<typeof vi.fn> }
  $executeRaw: ReturnType<typeof vi.fn>
}

const baseOrder = {
  id: 'order-1',
  userId: 'user-1',
  status: 'AWAITING_PAYMENT',
  totalKopecks: 150000,
  paymentInvId: BigInt(101),
  expiresAt: new Date(Date.now() + 60_000),
  paidAt: null,
  paymentIssue: null,
}

const baseItems = [
  { id: 'item-1', walkId: 'walk-1', quantity: 2, unitPriceKopecks: 75000 },
]

beforeEach(() => {
  vi.clearAllMocks()
  tx.order.findUnique.mockResolvedValue(baseOrder)
  tx.order.update.mockResolvedValue({ ...baseOrder })
  tx.ticket.createMany.mockResolvedValue({ count: 2 })
  tx.ticket.count.mockResolvedValue(0)
  tx.orderItem.findMany.mockResolvedValue(baseItems)
  tx.$executeRaw.mockResolvedValue(undefined)
  // Oversell check (spec oversell-detection O-1): no walk row → never oversold.
  ;(tx as unknown as { walk: { findMany: ReturnType<typeof vi.fn> } }).walk.findMany.mockResolvedValue([])
  sendMailMock.mockResolvedValue(undefined)
  prismaMock.user.findUnique.mockResolvedValue({ email: 'buyer@example.com' })
  prismaMock.orderItem.findMany.mockResolvedValue([{
    quantity: 2,
    walk: { title: 'Тест прогулка', startsAt: new Date('2025-01-15T07:00:00Z'), location: 'Серебряный бор' },
  }])
})

describe('applyPaymentResult — succeeded', () => {
  it('transitions order from AWAITING_PAYMENT to PAID and sets paidAt', async () => {
    await applyPaymentResult({
      invId: BigInt(101),
      status: 'succeeded',
      amountKopecks: 150000,
    })

    expect(tx.order.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'order-1' },
        data: expect.objectContaining({ status: 'PAID', paidAt: expect.any(Date) }),
      })
    )
  })

  it('creates one Ticket per seat (quantity 2 → 2 tickets)', async () => {
    await applyPaymentResult({ invId: BigInt(101), status: 'succeeded', amountKopecks: 150000 })

    expect(tx.ticket.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.arrayContaining([
          expect.objectContaining({ walkId: 'walk-1', orderId: 'order-1', userId: 'user-1' }),
        ]),
      })
    )
    const call = tx.ticket.createMany.mock.calls[0][0] as { data: unknown[] }
    expect(call.data).toHaveLength(2)
  })

  it('sends confirmation mail to the buyer email, not the userId', async () => {
    await applyPaymentResult({ invId: BigInt(101), status: 'succeeded', amountKopecks: 150000 })

    expect(prismaMock.user.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'user-1' } })
    )
    expect(sendMailMock).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'order-paid', to: 'buyer@example.com', data: expect.objectContaining({ orderId: 'order-1' }) })
    )
    expect(sendMailMock).not.toHaveBeenCalledWith(expect.objectContaining({ to: 'user-1' }))
  })

  it('logs and does not throw when the buyer user record is not found', async () => {
    prismaMock.user.findUnique.mockResolvedValue(null)

    await expect(
      applyPaymentResult({ invId: BigInt(101), status: 'succeeded', amountKopecks: 150000 })
    ).resolves.not.toThrow()

    expect(sendMailMock).not.toHaveBeenCalled()
    expect(logErrorMock).toHaveBeenCalledWith(
      expect.stringContaining('user not found'),
      expect.objectContaining({ userId: 'user-1' }),
    )
  })

  it('is a no-op when order is already PAID (idempotent)', async () => {
    tx.order.findUnique.mockResolvedValue({ ...baseOrder, status: 'PAID', paidAt: new Date() })
    tx.ticket.count.mockResolvedValue(2)

    await applyPaymentResult({ invId: BigInt(101), status: 'succeeded', amountKopecks: 150000 })

    expect(tx.ticket.createMany).not.toHaveBeenCalled()
    expect(sendMailMock).not.toHaveBeenCalled()
  })

  it('still marks PAID and creates tickets when order is EXPIRED (honour real payment)', async () => {
    tx.order.findUnique.mockResolvedValue({
      ...baseOrder,
      status: 'EXPIRED',
      expiresAt: new Date(Date.now() - 60_000),
    })

    await applyPaymentResult({ invId: BigInt(101), status: 'succeeded', amountKopecks: 150000 })

    expect(tx.order.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'PAID' }) })
    )
    expect(tx.ticket.createMany).toHaveBeenCalled()
  })

  it('sets paymentIssue and does NOT mark PAID when amount mismatches', async () => {
    await applyPaymentResult({
      invId: BigInt(101),
      status: 'succeeded',
      amountKopecks: 999, // wrong amount
    })

    expect(tx.order.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ paymentIssue: expect.any(String) }),
      })
    )
    const updateCall = tx.order.update.mock.calls[0][0] as { data: { status?: string } }
    expect(updateCall.data.status).not.toBe('PAID')
    expect(tx.ticket.createMany).not.toHaveBeenCalled()
  })

  it('logs an error (→ alert email) naming the order when the amount mismatches', async () => {
    await applyPaymentResult({ invId: BigInt(101), status: 'succeeded', amountKopecks: 999 })

    expect(logErrorMock).toHaveBeenCalledTimes(1)
    const [msg, context] = logErrorMock.mock.calls[0] as [string, Record<string, unknown>]
    // Order id in the message: alerts are de-duplicated per message, and every mismatch needs its own email.
    expect(msg).toContain('order-1')
    expect(context).toMatchObject({
      orderId: 'order-1',
      invId: '101',
      expectedKopecks: 150000,
      receivedKopecks: 999,
    })
  })

  it('does not log an error when the amount matches', async () => {
    await applyPaymentResult({ invId: BigInt(101), status: 'succeeded', amountKopecks: 150000 })
    expect(logErrorMock).not.toHaveBeenCalled()
  })
})

describe('applyPaymentResult — canceled', () => {
  it('transitions order to FAILED', async () => {
    await applyPaymentResult({ invId: BigInt(101), status: 'canceled', amountKopecks: 0 })

    expect(tx.order.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'FAILED' }) })
    )
  })

  it('does not create tickets', async () => {
    await applyPaymentResult({ invId: BigInt(101), status: 'canceled', amountKopecks: 0 })
    expect(tx.ticket.createMany).not.toHaveBeenCalled()
  })
})

describe('applyPaymentResult — pending', () => {
  it('makes no DB changes', async () => {
    await applyPaymentResult({ invId: BigInt(101), status: 'pending', amountKopecks: 150000 })
    expect(tx.order.update).not.toHaveBeenCalled()
    expect(tx.ticket.createMany).not.toHaveBeenCalled()
  })
})

describe('applyPaymentResult — unknown payment', () => {
  it('returns without error when order not found by paymentInvId', async () => {
    tx.order.findUnique.mockResolvedValue(null)
    await expect(
      applyPaymentResult({ invId: BigInt(999), status: 'succeeded', amountKopecks: 150000 })
    ).resolves.not.toThrow()
  })

  it('logs an error naming the payment when a SUCCEEDED payment matches no order (money taken, no order)', async () => {
    tx.order.findUnique.mockResolvedValue(null)
    await applyPaymentResult({ invId: BigInt(999), status: 'succeeded', amountKopecks: 150000, orderId: 'order-x' })
    expect(logErrorMock).toHaveBeenCalledTimes(1)
    const [msg, context] = logErrorMock.mock.calls[0] as [string, Record<string, unknown>]
    expect(msg).toContain('999')
    expect(context).toMatchObject({ invId: '999', orderId: 'order-x', amountKopecks: 150000 })
  })

  it('does not log an error for an unknown CANCELED or PENDING payment (no money taken)', async () => {
    tx.order.findUnique.mockResolvedValue(null)
    await applyPaymentResult({ invId: BigInt(999), status: 'canceled', amountKopecks: 150000 })
    await applyPaymentResult({ invId: BigInt(999), status: 'pending', amountKopecks: 150000 })
    expect(logErrorMock).not.toHaveBeenCalled()
  })
})

describe('applyPaymentResult — concurrent webhook idempotency (Bug 1 regression)', () => {
  it('acquires a FOR UPDATE lock on the order row before reading status', async () => {
    await applyPaymentResult({ invId: BigInt(101), status: 'succeeded', amountKopecks: 150000 })
    expect(tx.$executeRaw).toHaveBeenCalled()
  })

  it('does not create tickets when re-read after lock reveals PAID', async () => {
    // Simulates the second concurrent webhook: findOrder reads AWAITING_PAYMENT,
    // but by the time the FOR UPDATE lock is acquired the first webhook has
    // already committed → re-read returns PAID.
    tx.order.findUnique
      .mockResolvedValueOnce(baseOrder)              // findOrder: found by paymentInvId
      .mockResolvedValueOnce({ status: 'PAID' })     // re-read after lock

    await applyPaymentResult({ invId: BigInt(101), status: 'succeeded', amountKopecks: 150000 })

    expect(tx.ticket.createMany).not.toHaveBeenCalled()
  })

  it('does not send confirmation mail when re-read after lock reveals PAID', async () => {
    tx.order.findUnique
      .mockResolvedValueOnce(baseOrder)
      .mockResolvedValueOnce({ status: 'PAID' })

    await applyPaymentResult({ invId: BigInt(101), status: 'succeeded', amountKopecks: 150000 })

    expect(sendMailMock).not.toHaveBeenCalled()
  })

  it('does not update order status when re-read after lock reveals PAID', async () => {
    tx.order.findUnique
      .mockResolvedValueOnce(baseOrder)
      .mockResolvedValueOnce({ status: 'PAID' })

    await applyPaymentResult({ invId: BigInt(101), status: 'succeeded', amountKopecks: 150000 })

    expect(tx.order.update).not.toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'PAID' }) })
    )
  })
})

// Spec: dev/specs/robokassa-payment/spec.md — SC29.
describe('applyPaymentResult — Robokassa invoice lookup (SC29)', () => {
  it('finds the order by paymentInvId', async () => {
    await applyPaymentResult({ invId: BigInt(101), status: 'succeeded', amountKopecks: 150000 })
    expect(tx.order.findUnique.mock.calls[0][0]).toMatchObject({ where: { paymentInvId: BigInt(101) } })
  })

  it('does not fall back to orderId when no order has the invoice', async () => {
    tx.order.findUnique.mockResolvedValue(null)
    const outcome = await applyPaymentResult({ invId: BigInt(999), status: 'succeeded', amountKopecks: 150000, orderId: 'order-1' })
    expect(outcome).toBe('no-order')
    expect(tx.order.findUnique).toHaveBeenCalledTimes(1)
    expect(tx.order.update).not.toHaveBeenCalled()
  })

  it.each(['succeeded', 'canceled'] as const)(
    '%s: returns order-mismatch and writes nothing when orderId belongs to another order',
    async (status) => {
      const outcome = await applyPaymentResult({ invId: BigInt(101), status, amountKopecks: 150000, orderId: 'order-other' })
      expect(outcome).toBe('order-mismatch')
      expect(tx.order.update).not.toHaveBeenCalled()
      expect(tx.ticket.createMany).not.toHaveBeenCalled()
      expect(sendMailMock).not.toHaveBeenCalled()
    },
  )

  it('settles normally when orderId matches the order found by invoice', async () => {
    await expect(
      applyPaymentResult({ invId: BigInt(101), status: 'succeeded', amountKopecks: 150000, orderId: 'order-1' }),
    ).resolves.toBe('paid')
    expect(tx.order.findUnique.mock.calls[0][0]).toMatchObject({ where: { paymentInvId: BigInt(101) } })
  })

  it('saves opKey in the update that sets PAID, and writes no opKey when none is given', async () => {
    const paidUpdate = () =>
      (tx.order.update.mock.calls as Array<[{ data: Record<string, unknown> }]>).find(([args]) => args.data.status === 'PAID')?.[0].data

    await applyPaymentResult({ invId: BigInt(101), status: 'succeeded', amountKopecks: 150000, opKey: 'op-key-1' })
    expect(paidUpdate()).toMatchObject({ status: 'PAID', robokassaOpKey: 'op-key-1' })

    tx.order.update.mockClear()
    await applyPaymentResult({ invId: BigInt(101), status: 'succeeded', amountKopecks: 150000 })
    expect(paidUpdate()).not.toHaveProperty('robokassaOpKey')
  })

  it('log contexts carry invId as a string, never a bigint', async () => {
    tx.order.findUnique.mockResolvedValue(null)
    await applyPaymentResult({ invId: BigInt(999), status: 'succeeded', amountKopecks: 150000 })
    const [, context] = logErrorMock.mock.calls[0] as [string, Record<string, unknown>]
    expect(context.invId).toBe('999')
    expect(() => JSON.stringify(context)).not.toThrow()
  })
})
