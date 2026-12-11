import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const { tx, prismaMock, txDone, sendMailMock, log } = vi.hoisted(() => {
  const txMock = {
    order: { findUnique: vi.fn(), update: vi.fn() },
    orderItem: { findMany: vi.fn() },
    ticket: { createMany: vi.fn(), count: vi.fn() },
    walk: { findMany: vi.fn() },
    $executeRaw: vi.fn(),
  }
  const done = vi.fn()
  return {
    tx: txMock,
    txDone: done,
    sendMailMock: vi.fn(),
    log: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
    prismaMock: {
      $transaction: vi.fn(async (cb: (t: typeof txMock) => unknown) => {
        const result = await cb(txMock)
        done()
        return result
      }),
      user: { findUnique: vi.fn() },
      orderItem: { findMany: vi.fn() },
    },
  }
})

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))
vi.mock('@/lib/mail', () => ({ sendMail: sendMailMock }))
vi.mock('@/lib/appLogger', () => ({ createAppLogger: () => log }))

import { applyPaymentResult } from '@/lib/payments/applyPaymentResult'

const NOW = new Date('2026-12-11T12:00:00.000Z')
const MINUTE = 60_000

const order = (overrides: Record<string, unknown> = {}) => ({
  id: 'order-1',
  userId: 'user-1',
  status: 'AWAITING_PAYMENT',
  totalKopecks: 150000,
  yooKassaPaymentId: 'pay-1',
  expiresAt: new Date(NOW.getTime() + 5 * MINUTE),
  ...overrides,
})

const succeeded = { paymentId: 'pay-1', status: 'succeeded' as const, amountKopecks: 150000, orderId: 'order-1' }

/** capacity and ticket count (after createMany) per walk. */
function setWalks(walks: Record<string, { capacity: number; tickets: number }>, items?: { walkId: string; quantity: number }[]) {
  tx.orderItem.findMany.mockResolvedValue(
    (items ?? Object.keys(walks).map(walkId => ({ walkId, quantity: 1 }))).map(i => ({ ...i, hasBinoculars: null })),
  )
  tx.walk.findMany.mockResolvedValue(Object.entries(walks).map(([id, w]) => ({ id, capacity: w.capacity })))
  tx.ticket.count.mockImplementation(async ({ where }: { where: { walkId: string } }) => walks[where.walkId]?.tickets ?? 0)
}

const walkLockCalls = () =>
  tx.$executeRaw.mock.calls
    .map((call, i) => ({ sql: (call[0] as TemplateStringsArray).join('?'), value: call[1], order: tx.$executeRaw.mock.invocationCallOrder[i] }))
    .filter(c => c.sql.includes('"Walk"'))

const paymentIssueWrites = () =>
  tx.order.update.mock.calls.map(([args]) => args.data?.paymentIssue).filter((v): v is string => typeof v === 'string')

const oversellLogs = () => log.error.mock.calls.filter(([msg]) => String(msg).startsWith('walk oversold'))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  vi.clearAllMocks()
  tx.order.findUnique.mockReset()
  tx.order.findUnique.mockResolvedValueOnce(order()).mockResolvedValueOnce({ status: 'AWAITING_PAYMENT' })
  tx.order.update.mockResolvedValue({})
  tx.ticket.createMany.mockResolvedValue({ count: 1 })
  tx.$executeRaw.mockResolvedValue(1)
  setWalks({ 'walk-1': { capacity: 10, tickets: 11 } })
  sendMailMock.mockResolvedValue(undefined)
  prismaMock.user.findUnique.mockResolvedValue({ email: 'buyer@example.com' })
  prismaMock.orderItem.findMany.mockResolvedValue([])
})

afterEach(() => {
  vi.useRealTimers()
})

describe('oversell — detection (SC-1, SC-2)', () => {
  it('flags the order but still settles it, issues tickets and sends the mail', async () => {
    await expect(applyPaymentResult(succeeded)).resolves.toBe('paid')
    const issues = paymentIssueWrites()
    expect(issues).toHaveLength(1)
    expect(issues[0]).toContain('Oversold')
    expect(issues[0]).toContain('walk-1')
    expect(issues[0]).toContain('11')
    expect(issues[0]).toContain('10')
    expect(tx.order.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'PAID' }) }))
    expect(tx.ticket.createMany).toHaveBeenCalledTimes(1)
    expect(sendMailMock).toHaveBeenCalledWith(expect.objectContaining({ kind: 'order-paid' }))
  })

  it.each([[10], [7]])('does not flag or log when the walk has %i tickets for capacity 10', async (tickets) => {
    setWalks({ 'walk-1': { capacity: 10, tickets } })
    await expect(applyPaymentResult(succeeded)).resolves.toBe('paid')
    expect(paymentIssueWrites()).toHaveLength(0)
    expect(log.error).not.toHaveBeenCalled()
  })
})

describe('oversell — alert (SC-3, SC-4)', () => {
  it('logs one error after the transaction committed, with ids and numbers', async () => {
    await applyPaymentResult(succeeded)
    const logs = oversellLogs()
    expect(logs).toHaveLength(1)
    expect(logs[0][0]).toBe('walk oversold: order order-1 — walk walk-1 has 11 tickets for capacity 10')
    expect(logs[0][1]).toEqual({ orderId: 'order-1', walkId: 'walk-1', capacity: 10, paidTickets: 11, minutesLate: 0 })
    expect(log.error.mock.invocationCallOrder[0]).toBeGreaterThan(txDone.mock.invocationCallOrder[0])
  })

  it('keeps the order id inside the first 60 characters (one alert email per order)', async () => {
    await applyPaymentResult(succeeded)
    expect(String(oversellLogs()[0][0]).slice(0, 60)).toContain('order-1')
  })

  it('reports whole minutes past the hold for a late payment', async () => {
    tx.order.findUnique.mockReset()
    tx.order.findUnique
      .mockResolvedValueOnce(order({ expiresAt: new Date(NOW.getTime() - 37 * MINUTE - 20_000) }))
      .mockResolvedValueOnce({ status: 'AWAITING_PAYMENT' })
    await applyPaymentResult(succeeded)
    expect(oversellLogs()[0][1]).toMatchObject({ minutesLate: 37 })
  })

  it('logs nothing and propagates when ticket creation fails', async () => {
    tx.ticket.createMany.mockRejectedValue(new Error('db down'))
    await expect(applyPaymentResult(succeeded)).rejects.toThrow('db down')
    expect(log.error).not.toHaveBeenCalled()
  })
})

describe('oversell — locks (SC-5)', () => {
  it('locks every walk of the order before creating tickets, in ascending id order', async () => {
    setWalks(
      { 'walk-b': { capacity: 10, tickets: 3 }, 'walk-a': { capacity: 10, tickets: 3 } },
      [{ walkId: 'walk-b', quantity: 1 }, { walkId: 'walk-a', quantity: 2 }, { walkId: 'walk-b', quantity: 1 }],
    )
    await applyPaymentResult(succeeded)
    const locks = walkLockCalls()
    expect(locks.map(l => l.value)).toEqual(['walk-a', 'walk-b'])
    for (const lock of locks) {
      expect(lock.sql).toContain('FOR UPDATE')
      expect(lock.order).toBeLessThan(tx.ticket.createMany.mock.invocationCallOrder[0])
    }
  })
})

describe('oversell — several walks (SC-6)', () => {
  it('names only the oversold walk', async () => {
    setWalks({ 'walk-a': { capacity: 10, tickets: 5 }, 'walk-b': { capacity: 4, tickets: 6 } })
    await applyPaymentResult(succeeded)
    const [issue] = paymentIssueWrites()
    expect(issue).toContain('walk-b')
    expect(issue).not.toContain('walk-a')
  })

  it('names both walks and logs once, with the first sorted walk in the message', async () => {
    setWalks({ 'walk-b': { capacity: 4, tickets: 6 }, 'walk-a': { capacity: 10, tickets: 12 } })
    await applyPaymentResult(succeeded)
    const [issue] = paymentIssueWrites()
    expect(issue).toContain('walk-a')
    expect(issue).toContain('walk-b')
    const logs = oversellLogs()
    expect(logs).toHaveLength(1)
    expect(logs[0][0]).toBe('walk oversold: order order-1 — walk walk-a has 12 tickets for capacity 10')
    expect(JSON.stringify(logs[0][1])).toContain('walk-b')
  })
})

describe('oversell — only on a real settlement (SC-7)', () => {
  const expectNoCapacityWork = () => {
    expect(walkLockCalls()).toHaveLength(0)
    expect(tx.walk.findMany).not.toHaveBeenCalled()
    expect(tx.ticket.count).not.toHaveBeenCalled()
  }

  it('already-paid', async () => {
    tx.order.findUnique.mockReset()
    tx.order.findUnique.mockResolvedValueOnce(order({ status: 'PAID' })).mockResolvedValueOnce({ status: 'PAID' })
    await expect(applyPaymentResult(succeeded)).resolves.toBe('already-paid')
    expectNoCapacityWork()
  })

  it('amount-mismatch', async () => {
    await expect(applyPaymentResult({ ...succeeded, amountKopecks: 1 })).resolves.toBe('amount-mismatch')
    expectNoCapacityWork()
  })

  it.each([['canceled'], ['pending']] as const)('%s', async (status) => {
    await applyPaymentResult({ ...succeeded, status })
    expectNoCapacityWork()
  })

  it('no-order', async () => {
    tx.order.findUnique.mockReset()
    tx.order.findUnique.mockResolvedValue(null)
    await expect(applyPaymentResult(succeeded)).resolves.toBe('no-order')
    expectNoCapacityWork()
  })
})

describe('oversell — what is counted (SC-8)', () => {
  it('counts all tickets of the walk and never reads other orders\' holds', async () => {
    await applyPaymentResult(succeeded)
    expect(tx.ticket.count).toHaveBeenCalledWith({ where: { walkId: 'walk-1' } })
    expect(tx.orderItem.findMany).toHaveBeenCalledTimes(1)
    expect(tx.orderItem.findMany.mock.calls[0][0]).toMatchObject({ where: { orderId: 'order-1' } })
  })
})

describe('oversell — failures propagate (SC-9)', () => {
  it('rethrows when reading capacity fails', async () => {
    tx.walk.findMany.mockRejectedValue(new Error('capacity read failed'))
    await expect(applyPaymentResult(succeeded)).rejects.toThrow('capacity read failed')
    expect(sendMailMock).not.toHaveBeenCalled()
  })

  it('rethrows when counting fails', async () => {
    tx.ticket.count.mockRejectedValue(new Error('count failed'))
    await expect(applyPaymentResult(succeeded)).rejects.toThrow('count failed')
  })
})

describe('oversell — privacy (SC-10)', () => {
  it('logs no email or name', async () => {
    await applyPaymentResult(succeeded)
    const logged = JSON.stringify(log.error.mock.calls)
    expect(logged).not.toContain('buyer@example.com')
    expect(logged).not.toContain('@')
  })
})
