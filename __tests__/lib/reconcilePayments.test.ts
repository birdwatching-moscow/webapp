import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const { findManyMock, getPaymentMock, createPaymentMock, applyMock, log } = vi.hoisted(() => ({
  findManyMock: vi.fn(),
  getPaymentMock: vi.fn(),
  createPaymentMock: vi.fn(),
  applyMock: vi.fn(),
  log: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

vi.mock('@/lib/prisma', () => ({ prisma: { order: { findMany: findManyMock } } }))
vi.mock('@/lib/payments/yookassa', () => ({ getPayment: getPaymentMock, createPayment: createPaymentMock }))
vi.mock('@/lib/payments/applyPaymentResult', () => ({ applyPaymentResult: applyMock }))
vi.mock('@/lib/appLogger', () => ({ createAppLogger: () => log }))

import { reconcilePayments } from '@/lib/jobs/reconcilePayments'

const NOW = new Date('2026-12-11T12:00:00.000Z')
const MINUTE = 60_000
const HOUR = 60 * MINUTE
const CALL_DELAY_MS = 250
const BATCH_SIZE = 50

const row = (n: number) => ({ id: `order-${n}`, yooKassaPaymentId: `pay-${n}` })
const payment = (n: number, status: string, amountKopecks: number | undefined = 150000) =>
  ({ id: `pay-${n}`, status, amountKopecks })

/** Runs the job to completion through the fake-timer pauses. */
async function run(now = NOW) {
  const promise = reconcilePayments(now)
  await vi.runAllTimersAsync()
  return promise
}

const allLogged = () => JSON.stringify([log.error.mock.calls, log.warn.mock.calls, log.info.mock.calls])
const reconciledLogs = () => log.error.mock.calls.filter(([msg]) => String(msg).startsWith('payment reconciled after missed webhook'))

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  findManyMock.mockResolvedValue([row(1)])
  getPaymentMock.mockImplementation(async (id: string) => ({ id, status: 'pending' }))
  applyMock.mockResolvedValue('paid')
})

afterEach(() => {
  vi.useRealTimers()
})

describe('reconcilePayments — selection (SC-B1)', () => {
  it('selects unpaid orders with a payment id, created 20 min – 48 h ago, newest first, max 50', async () => {
    await run()
    expect(findManyMock).toHaveBeenCalledTimes(1)
    const args = findManyMock.mock.calls[0][0]
    // Changed with human OK (mismatch-alert-repeats O-5): already-flagged orders are no longer re-checked.
    expect(args.where).toEqual({
      status: { in: ['PENDING', 'AWAITING_PAYMENT'] },
      yooKassaPaymentId: { not: null },
      paymentIssue: null,
      createdAt: { gte: new Date(NOW.getTime() - 48 * HOUR), lte: new Date(NOW.getTime() - 20 * MINUTE) },
    })
    expect(args.orderBy).toEqual({ createdAt: 'desc' })
    expect(args.take).toBe(BATCH_SIZE)
    expect(args.select).toEqual({ id: true, yooKassaPaymentId: true })
  })

  it('does not filter on expiresAt, so an expired AWAITING_PAYMENT order is still checked', async () => {
    await run()
    expect(findManyMock.mock.calls[0][0].where).not.toHaveProperty('expiresAt')
  })

  it('warns when the batch is full', async () => {
    findManyMock.mockResolvedValue(Array.from({ length: BATCH_SIZE }, (_, i) => row(i)))
    await run()
    expect(log.warn).toHaveBeenCalledWith('payment reconciliation batch full', expect.anything())
  })
})

describe('reconcilePayments — succeeded (SC-B2, SC-B3)', () => {
  it('settles with the provider amount and logs one error per reconciled order', async () => {
    getPaymentMock.mockResolvedValue(payment(1, 'succeeded', 149900))
    const result = await run()

    expect(applyMock).toHaveBeenCalledWith({
      paymentId: 'pay-1', status: 'succeeded', amountKopecks: 149900, orderId: 'order-1',
    })
    expect(log.error).toHaveBeenCalledWith(
      'payment reconciled after missed webhook: order order-1',
      { orderId: 'order-1', paymentId: 'pay-1', amountKopecks: 149900 },
    )
    expect(result).toMatchObject({ checked: 1, paid: 1, failed: 0 })
  })

  it.each([['already-paid'], ['amount-mismatch']])('logs no «reconciled» record when the outcome is %s', async (outcome) => {
    getPaymentMock.mockResolvedValue(payment(1, 'succeeded'))
    applyMock.mockResolvedValue(outcome)
    const result = await run()
    expect(reconciledLogs()).toHaveLength(0)
    expect(result).toMatchObject({ checked: 1, paid: 0 })
  })
})

describe('reconcilePayments — canceled and pending (SC-B4)', () => {
  it('applies a canceled payment and warns', async () => {
    getPaymentMock.mockResolvedValue(payment(1, 'canceled'))
    applyMock.mockResolvedValue('canceled')
    const result = await run()
    expect(applyMock).toHaveBeenCalledWith(expect.objectContaining({ paymentId: 'pay-1', status: 'canceled', orderId: 'order-1' }))
    expect(log.warn).toHaveBeenCalledWith('payment canceled reconciled after missed webhook', expect.objectContaining({ orderId: 'order-1' }))
    expect(result).toMatchObject({ checked: 1, canceled: 1 })
  })

  it.each([['pending'], ['waiting_for_capture']])('skips %s without writing or logging', async (status) => {
    getPaymentMock.mockResolvedValue(payment(1, status))
    const result = await run()
    expect(applyMock).not.toHaveBeenCalled()
    expect(log.error).not.toHaveBeenCalled()
    expect(log.warn).not.toHaveBeenCalled()
    expect(result).toMatchObject({ checked: 1, pending: 1 })
  })
})

describe('reconcilePayments — error isolation (SC-B5)', () => {
  beforeEach(() => {
    findManyMock.mockResolvedValue([row(1), row(2), row(3)])
  })

  it('keeps going when getPayment throws for one order', async () => {
    getPaymentMock.mockImplementation(async (id: string) => {
      if (id === 'pay-2') throw Object.assign(new Error('ЮKassa get payment failed with status 503'), { status: 503 })
      return { id, status: 'succeeded', amountKopecks: 150000 }
    })
    const result = await run()
    expect(applyMock).toHaveBeenCalledTimes(2)
    expect(log.error).toHaveBeenCalledWith('payment reconciliation failed for order order-2', expect.objectContaining({ err: expect.any(Error) }))
    expect(result).toMatchObject({ checked: 3, paid: 2, failed: 1 })
  })

  it('keeps going when applyPaymentResult throws for one order', async () => {
    getPaymentMock.mockImplementation(async (id: string) => ({ id, status: 'succeeded', amountKopecks: 150000 }))
    applyMock.mockImplementation(async ({ orderId }: { orderId: string }) => {
      if (orderId === 'order-1') throw new Error('db down')
      return 'paid'
    })
    const result = await run()
    expect(applyMock).toHaveBeenCalledTimes(3)
    expect(log.error).toHaveBeenCalledWith('payment reconciliation failed for order order-1', expect.anything())
    expect(result).toMatchObject({ paid: 2, failed: 1 })
  })

  it('stops the run early when ЮKassa answers 429', async () => {
    getPaymentMock.mockRejectedValue(Object.assign(new Error('ЮKassa get payment failed with status 429'), { status: 429 }))
    const result = await run()
    expect(getPaymentMock).toHaveBeenCalledTimes(1)
    expect(result).toMatchObject({ failed: 1 })
  })
})

describe('reconcilePayments — overlap guard (SC-B7)', () => {
  it('a second call while one runs returns skipped without touching the DB or ЮKassa', async () => {
    const first = reconcilePayments(NOW)
    const second = await reconcilePayments(NOW)
    expect(second).toEqual({ skipped: true })
    await vi.runAllTimersAsync()
    await first
    expect(findManyMock).toHaveBeenCalledTimes(1)
    expect(getPaymentMock).toHaveBeenCalledTimes(1)
  })

  it('runs again after a completed run', async () => {
    await run()
    await run()
    expect(findManyMock).toHaveBeenCalledTimes(2)
  })

  it('runs again after a run that threw', async () => {
    findManyMock.mockRejectedValueOnce(new Error('db down'))
    const failed = reconcilePayments(NOW)
    await expect(failed).rejects.toThrow('db down')
    await run()
    expect(findManyMock).toHaveBeenCalledTimes(2)
  })
})

describe('reconcilePayments — pacing (SC-B8)', () => {
  it('calls ЮKassa strictly one at a time with a 250 ms pause between calls', async () => {
    findManyMock.mockResolvedValue([row(1), row(2), row(3)])
    const promise = reconcilePayments(NOW)

    await vi.advanceTimersByTimeAsync(0)
    expect(getPaymentMock).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(CALL_DELAY_MS - 1)
    expect(getPaymentMock).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(getPaymentMock).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(CALL_DELAY_MS)
    expect(getPaymentMock).toHaveBeenCalledTimes(3)

    await vi.runAllTimersAsync()
    await expect(promise).resolves.toMatchObject({ checked: 3 })
  })

  it('makes no ЮKassa call when nothing is selected', async () => {
    findManyMock.mockResolvedValue([])
    await expect(run()).resolves.toEqual({ checked: 0, paid: 0, canceled: 0, pending: 0, failed: 0 })
    expect(getPaymentMock).not.toHaveBeenCalled()
  })
})

describe('reconcilePayments — missing amount (SC-B9)', () => {
  it('treats a succeeded payment without amount as a failure for that order', async () => {
    getPaymentMock.mockResolvedValue({ id: 'pay-1', status: 'succeeded' })
    const result = await run()
    expect(applyMock).not.toHaveBeenCalled()
    expect(log.error).toHaveBeenCalledWith('payment reconciliation failed for order order-1', expect.anything())
    expect(result).toMatchObject({ failed: 1, paid: 0 })
  })
})

describe('reconcilePayments — read-only and private (SC-B11, SC-B12)', () => {
  it('never creates a payment', async () => {
    findManyMock.mockResolvedValue([row(1), row(2)])
    getPaymentMock.mockImplementation(async (id: string) => ({ id, status: 'succeeded', amountKopecks: 150000 }))
    await run()
    expect(createPaymentMock).not.toHaveBeenCalled()
  })

  it('logs only ids, amounts and statuses', async () => {
    findManyMock.mockResolvedValue([row(1), row(2)])
    getPaymentMock.mockImplementation(async (id: string) => ({
      id, status: id === 'pay-1' ? 'succeeded' : 'canceled', amountKopecks: 150000,
      description: 'Прогулка для buyer@example.com',
    }))
    applyMock.mockImplementation(async ({ status }: { status: string }) => (status === 'succeeded' ? 'paid' : 'canceled'))
    await run()
    const logged = allLogged()
    expect(logged).not.toContain('buyer@example.com')
    expect(logged).not.toContain('Прогулка')
  })
})
