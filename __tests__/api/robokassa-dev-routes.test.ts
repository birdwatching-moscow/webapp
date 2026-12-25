// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'

// Spec: dev/specs/robokassa-payment/spec.md — section 10, SC42, SC43.
// The pay route goes through the REAL ResultURL handler (signature, amount, order checks); only the
// state machine is mocked, so the assertions show what the real route handed to it.

const { applyMock, envMock, notFoundMock } = vi.hoisted(() => ({
  applyMock: vi.fn(),
  envMock: {
    ROBOKASSA_MODE: 'stub' as 'stub' | 'test' | 'live',
    ROBOKASSA_MERCHANT_LOGIN: undefined as string | undefined,
    ROBOKASSA_PASSWORD1: undefined as string | undefined,
    ROBOKASSA_PASSWORD2: undefined as string | undefined,
    ROBOKASSA_HASH_ALGORITHM: 'md5',
    ROBOKASSA_VERIFY_IP: false,
  },
  notFoundMock: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND')
  }),
}))

vi.mock('@/lib/payments/applyPaymentResult', () => ({ applyPaymentResult: applyMock }))
vi.mock('@/lib/env', () => ({ env: envMock }))
vi.mock('@/lib/appLogger', () => ({
  createAppLogger: () => ({ error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() }),
}))
vi.mock('next/navigation', () => ({ notFound: notFoundMock, useSearchParams: () => new URLSearchParams() }))

import { POST as pay } from '@/app/api/dev/robokassa/pay/route'
import { POST as cancel } from '@/app/api/dev/robokassa/cancel/route'
import DevRobokassaStubPage from '@/app/(site)/dev/robokassa/[invId]/page'

const ORDER_ID = '0f8b3c2e-1d4a-4f7e-9a6b-123456789abc'

const json = (url: string, body: unknown) =>
  new Request(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

const payRequest = (body: unknown = { invId: '101', orderId: ORDER_ID, amount: '1500.00' }) =>
  json('http://localhost/api/dev/robokassa/pay', body)

const cancelRequest = (body: unknown = { invId: '101', orderId: ORDER_ID }) =>
  json('http://localhost/api/dev/robokassa/cancel', body)

beforeEach(() => {
  vi.clearAllMocks()
  envMock.ROBOKASSA_MODE = 'stub'
  envMock.ROBOKASSA_VERIFY_IP = false
  applyMock.mockResolvedValue('paid')
})

describe('dev stub routes are stub-only (SC42)', () => {
  it.each(['test', 'live'] as const)('%s mode: pay and cancel answer 404 and touch nothing', async (mode) => {
    envMock.ROBOKASSA_MODE = mode
    envMock.ROBOKASSA_MERCHANT_LOGIN = 'shop'
    envMock.ROBOKASSA_PASSWORD1 = 'p1'
    envMock.ROBOKASSA_PASSWORD2 = 'p2'
    expect((await pay(payRequest())).status).toBe(404)
    expect((await cancel(cancelRequest())).status).toBe(404)
    expect(applyMock).not.toHaveBeenCalled()
  })

  it.each(['test', 'live'] as const)('%s mode: the stub page is not found', async (mode) => {
    envMock.ROBOKASSA_MODE = mode
    await expect(DevRobokassaStubPage({ params: Promise.resolve({ invId: '101' }) })).rejects.toThrow('NEXT_NOT_FOUND')
  })

  it('stub mode: the stub page renders', async () => {
    await expect(DevRobokassaStubPage({ params: Promise.resolve({ invId: '101' }) })).resolves.toBeTruthy()
    expect(notFoundMock).not.toHaveBeenCalled()
  })
})

describe('dev stub pay (SC43)', () => {
  it('settles the order through the real ResultURL handler with a live-format signed callback', async () => {
    const res = await pay(payRequest())
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
    expect(applyMock).toHaveBeenCalledWith({ invId: BigInt(101), status: 'succeeded', amountKopecks: 150000, orderId: ORDER_ID })
  })

  it('reports failure when the ResultURL handler refuses the callback (IP check left on)', async () => {
    envMock.ROBOKASSA_VERIFY_IP = true
    const res = await pay(payRequest())
    expect(res.status).toBe(502)
    expect(await res.json()).toEqual({ ok: false, status: 403 })
    expect(applyMock).not.toHaveBeenCalled()
  })

  it.each([
    [{ orderId: ORDER_ID, amount: '1500.00' }],
    [{ invId: 'abc', orderId: ORDER_ID, amount: '1500.00' }],
    [{ invId: '101', orderId: ORDER_ID, amount: '1,5' }],
    [{ invId: '101', amount: '1500.00' }],
  ])('rejects the body %j with 400', async (body) => {
    expect((await pay(payRequest(body))).status).toBe(400)
    expect(applyMock).not.toHaveBeenCalled()
  })
})

describe('dev stub cancel (SC43)', () => {
  it('fails the order as reconciliation would (Robokassa sends no cancel notification)', async () => {
    applyMock.mockResolvedValue('canceled')
    const res = await cancel(cancelRequest())
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
    expect(applyMock).toHaveBeenCalledWith({ invId: BigInt(101), status: 'canceled', amountKopecks: 0, orderId: ORDER_ID })
  })

  it('reports an order that does not match the invoice', async () => {
    applyMock.mockResolvedValue('order-mismatch')
    const res = await cancel(cancelRequest())
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ ok: false })
  })

  it('rejects a body without invId with 400', async () => {
    expect((await cancel(cancelRequest({ orderId: ORDER_ID }))).status).toBe(400)
  })
})
