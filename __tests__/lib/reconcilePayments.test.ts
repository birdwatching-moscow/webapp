import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// Spec: dev/specs/robokassa-payment/spec.md — section 7, SC30–SC32
// (the overlap, pacing and privacy guards are carried over from the previous provider).

const { findManyMock, getOpStateMock, applyMock, log, envMock } = vi.hoisted(() => ({
  findManyMock: vi.fn(),
  getOpStateMock: vi.fn(),
  applyMock: vi.fn(),
  log: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
  envMock: { ROBOKASSA_MODE: 'live' as 'stub' | 'test' | 'live' },
}))

vi.mock('@/lib/prisma', () => ({ prisma: { order: { findMany: findManyMock } } }))
vi.mock('@/lib/payments/robokassa/opState', () => ({ getOpState: getOpStateMock }))
vi.mock('@/lib/payments/applyPaymentResult', () => ({ applyPaymentResult: applyMock }))
vi.mock('@/lib/appLogger', () => ({ createAppLogger: () => log }))
vi.mock('@/lib/env', () => ({ env: envMock }))

import { reconcilePayments } from '@/lib/jobs/reconcilePayments'

const NOW = new Date('2026-12-11T12:00:00.000Z')
const MINUTE = 60_000
const HOUR = 60 * MINUTE
const CALL_DELAY_MS = 250
const BATCH_SIZE = 50

const row = (n: number) => ({ id: `order-${n}`, paymentInvId: BigInt(n) })
/** `outSum: null` = Robokassa sent no OutSum. */
const succeeded = (n: number, outSum: string | null = '1500.000000') => ({
  status: 'succeeded',
  stateCode: 100,
  ...(outSum !== null && { outSum }),
  opKey: `op-key-${n}`,
})

/** Runs the job to completion through the fake-timer pauses. */
async function run(now = NOW) {
  const promise = reconcilePayments(now)
  await vi.runAllTimersAsync()
  return promise
}

const allLogged = () =>
  JSON.stringify([log.error.mock.calls, log.warn.mock.calls, log.info.mock.calls], (_key, value: unknown) =>
    typeof value === 'bigint' ? `BIGINT:${value.toString()}` : value,
  )
const reconciledLogs = () => log.error.mock.calls.filter(([msg]) => String(msg).startsWith('payment reconciled after missed webhook'))

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  envMock.ROBOKASSA_MODE = 'live'
  findManyMock.mockResolvedValue([row(1)])
  getOpStateMock.mockResolvedValue({ status: 'pending', stateCode: 5 })
  applyMock.mockResolvedValue('paid')
})

afterEach(() => {
  vi.useRealTimers()
})

describe('reconcilePayments — modes (SC30)', () => {
  it.each(['stub', 'test'] as const)('%s mode: skipped, with no DB query and no Robokassa call', async (mode) => {
    envMock.ROBOKASSA_MODE = mode
    await expect(run()).resolves.toEqual({ skipped: true })
    expect(findManyMock).not.toHaveBeenCalled()
    expect(getOpStateMock).not.toHaveBeenCalled()
  })
})

describe('reconcilePayments — selection', () => {
  it('selects unpaid, unflagged orders created 20 min – 48 h ago, newest first, max 50, by invoice', async () => {
    await run()
    expect(findManyMock).toHaveBeenCalledTimes(1)
    const args = findManyMock.mock.calls[0][0]
    expect(args.where).toEqual({
      status: { in: ['PENDING', 'AWAITING_PAYMENT'] },
      paymentIssue: null,
      createdAt: { gte: new Date(NOW.getTime() - 48 * HOUR), lte: new Date(NOW.getTime() - 20 * MINUTE) },
    })
    expect(args.orderBy).toEqual({ createdAt: 'desc' })
    expect(args.take).toBe(BATCH_SIZE)
    expect(args.select).toEqual({ id: true, paymentInvId: true })
  })

  it('asks Robokassa by paymentInvId', async () => {
    await run()
    expect(getOpStateMock).toHaveBeenCalledWith(BigInt(1))
  })

  it('warns when the batch is full', async () => {
    findManyMock.mockResolvedValue(Array.from({ length: BATCH_SIZE }, (_, i) => row(i + 1)))
    await run()
    expect(log.warn).toHaveBeenCalledWith('payment reconciliation batch full', expect.anything())
  })
})

describe('reconcilePayments — succeeded (SC31)', () => {
  it('settles with the provider amount and OpKey, and logs one error per reconciled order', async () => {
    getOpStateMock.mockResolvedValue(succeeded(1, '1499.000000'))
    const result = await run()

    expect(applyMock).toHaveBeenCalledWith({
      invId: BigInt(1), status: 'succeeded', amountKopecks: 149900, orderId: 'order-1', opKey: 'op-key-1',
    })
    expect(log.error).toHaveBeenCalledWith(
      'payment reconciled after missed webhook: order order-1',
      { orderId: 'order-1', invId: '1', amountKopecks: 149900 },
    )
    expect(result).toMatchObject({ checked: 1, paid: 1, failed: 0 })
  })

  it.each([['already-paid'], ['amount-mismatch'], ['order-mismatch']])(
    'logs no «reconciled» record when the outcome is %s (a webhook won the race, or a human must look)',
    async (outcome) => {
      getOpStateMock.mockResolvedValue(succeeded(1))
      applyMock.mockResolvedValue(outcome)
      const result = await run()
      expect(reconciledLogs()).toHaveLength(0)
      expect(result).toMatchObject({ checked: 1, paid: 0 })
    },
  )

  it.each([[null], ['abc'], ['10.005000']])('a succeeded state with OutSum %j is a failure for that order', async (outSum) => {
    getOpStateMock.mockResolvedValue(succeeded(1, outSum))
    const result = await run()
    expect(applyMock).not.toHaveBeenCalled()
    expect(log.error).toHaveBeenCalledWith('payment reconciliation failed for order order-1', expect.anything())
    expect(result).toMatchObject({ failed: 1, paid: 0 })
  })
})

describe('reconcilePayments — canceled, not found, pending (SC31)', () => {
  it.each([
    [{ status: 'canceled', stateCode: 10 }],
    [{ status: 'not-found' }],
  ])('applies %j as canceled and warns', async (state) => {
    getOpStateMock.mockResolvedValue(state)
    applyMock.mockResolvedValue('canceled')
    const result = await run()
    expect(applyMock).toHaveBeenCalledWith({ invId: BigInt(1), status: 'canceled', amountKopecks: 0, orderId: 'order-1' })
    expect(log.warn).toHaveBeenCalledWith('payment canceled reconciled after missed webhook', expect.objectContaining({ orderId: 'order-1', invId: '1' }))
    expect(result).toMatchObject({ checked: 1, canceled: 1 })
  })

  it('skips a pending state without writing or logging', async () => {
    getOpStateMock.mockResolvedValue({ status: 'pending', stateCode: 50 })
    const result = await run()
    expect(applyMock).not.toHaveBeenCalled()
    expect(log.error).not.toHaveBeenCalled()
    expect(log.warn).not.toHaveBeenCalled()
    expect(result).toMatchObject({ checked: 1, pending: 1 })
  })
})

describe('reconcilePayments — error isolation (SC32)', () => {
  beforeEach(() => {
    findManyMock.mockResolvedValue([row(1), row(2), row(3)])
  })

  it('keeps going when getOpState throws for one order', async () => {
    getOpStateMock.mockImplementation(async (invId: bigint) => {
      if (invId === BigInt(2)) throw Object.assign(new Error('Robokassa OpStateExt failed with status 503'), { status: 503 })
      return succeeded(Number(invId))
    })
    const result = await run()
    expect(applyMock).toHaveBeenCalledTimes(2)
    expect(log.error).toHaveBeenCalledWith('payment reconciliation failed for order order-2', expect.objectContaining({ err: expect.any(Error), invId: '2' }))
    expect(result).toMatchObject({ checked: 3, paid: 2, failed: 1 })
  })

  it('keeps going on an unknown Result.Code', async () => {
    getOpStateMock.mockImplementation(async (invId: bigint) => {
      if (invId === BigInt(1)) throw new Error('Robokassa OpStateExt result code 1000')
      return succeeded(Number(invId))
    })
    const result = await run()
    expect(result).toMatchObject({ checked: 3, paid: 2, failed: 1 })
  })

  it('keeps going when applyPaymentResult throws for one order', async () => {
    getOpStateMock.mockImplementation(async (invId: bigint) => succeeded(Number(invId)))
    applyMock.mockImplementation(async ({ orderId }: { orderId: string }) => {
      if (orderId === 'order-1') throw new Error('db down')
      return 'paid'
    })
    const result = await run()
    expect(applyMock).toHaveBeenCalledTimes(3)
    expect(log.error).toHaveBeenCalledWith('payment reconciliation failed for order order-1', expect.anything())
    expect(result).toMatchObject({ paid: 2, failed: 1 })
  })

  it('stops the run early when Robokassa answers 429', async () => {
    getOpStateMock.mockRejectedValue(Object.assign(new Error('Robokassa OpStateExt failed with status 429'), { status: 429 }))
    const result = await run()
    expect(getOpStateMock).toHaveBeenCalledTimes(1)
    expect(result).toMatchObject({ failed: 1 })
  })
})

describe('reconcilePayments — overlap guard', () => {
  it('a second call while one runs returns skipped without touching the DB or Robokassa', async () => {
    const first = reconcilePayments(NOW)
    const second = await reconcilePayments(NOW)
    expect(second).toEqual({ skipped: true })
    await vi.runAllTimersAsync()
    await first
    expect(findManyMock).toHaveBeenCalledTimes(1)
    expect(getOpStateMock).toHaveBeenCalledTimes(1)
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

describe('reconcilePayments — pacing', () => {
  it('calls Robokassa strictly one at a time with a 250 ms pause between calls', async () => {
    findManyMock.mockResolvedValue([row(1), row(2), row(3)])
    const promise = reconcilePayments(NOW)

    await vi.advanceTimersByTimeAsync(0)
    expect(getOpStateMock).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(CALL_DELAY_MS - 1)
    expect(getOpStateMock).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(getOpStateMock).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(CALL_DELAY_MS)
    expect(getOpStateMock).toHaveBeenCalledTimes(3)

    await vi.runAllTimersAsync()
    await expect(promise).resolves.toMatchObject({ checked: 3 })
  })

  it('makes no Robokassa call when nothing is selected', async () => {
    findManyMock.mockResolvedValue([])
    await expect(run()).resolves.toEqual({ checked: 0, paid: 0, canceled: 0, pending: 0, failed: 0 })
    expect(getOpStateMock).not.toHaveBeenCalled()
  })
})

describe('reconcilePayments — private logs (SC28)', () => {
  it('logs no bigint and no OpKey', async () => {
    findManyMock.mockResolvedValue([row(1), row(2)])
    getOpStateMock.mockImplementation(async (invId: bigint) =>
      invId === BigInt(1) ? succeeded(1) : { status: 'canceled', stateCode: 10 },
    )
    applyMock.mockImplementation(async ({ status }: { status: string }) => (status === 'succeeded' ? 'paid' : 'canceled'))
    await run()
    const logged = allLogged()
    expect(logged).not.toContain('BIGINT:')
    expect(logged).not.toContain('op-key-1')
  })
})
