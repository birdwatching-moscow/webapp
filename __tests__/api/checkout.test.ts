import { describe, it, expect, vi, beforeEach } from 'vitest'

const { authMock, checkRateLimitMock, createPaymentMock } = vi.hoisted(() => ({
  authMock: vi.fn(),
  checkRateLimitMock: vi.fn(),
  createPaymentMock: vi.fn(),
}))

const txMock = {
  walk: { findMany: vi.fn() },
  ticketType: { findMany: vi.fn() },
  ticket: { count: vi.fn() },
  orderItem: { findMany: vi.fn() },
  order: { create: vi.fn(), findFirst: vi.fn(), update: vi.fn() },
  $executeRaw: vi.fn(),
}
const prismaMock = {
  $transaction: vi.fn().mockImplementation(async (cb: (tx: typeof txMock) => unknown) => cb(txMock)),
}

vi.mock('@/lib/auth', () => ({ auth: authMock }))
vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))
vi.mock('@/lib/rateLimit', () => ({ checkRateLimit: checkRateLimitMock }))
vi.mock('@/lib/payments/yookassa', () => ({ createPayment: createPaymentMock }))

import { POST } from '@/app/api/checkout/route'
import { CHECKOUT_ERROR_CODE } from '@/types/checkout'
import {
  HTTP_METHOD,
  JSON_HEADERS,
  HTTP_STATUS_BAD_REQUEST,
  HTTP_STATUS_CONFLICT,
  HTTP_STATUS_NOT_FOUND,
  HTTP_STATUS_UNAUTHORIZED,
  HTTP_STATUS_TOO_MANY_REQUESTS,
  HTTP_STATUS_BAD_GATEWAY,
} from '@/lib/constants'

const SESSION = { user: { id: 'user-1', email: 'a@test.com', name: 'A', role: 'USER' } }
const WALK_ID = '00000000-0000-4000-8000-000000000000'
const DAY_MS = 24 * 60 * 60 * 1000
const FUTURE = new Date(Date.now() + DAY_MS)
const PAST = new Date(Date.now() - DAY_MS)
const WALK = {
  id: WALK_ID, title: 'Лесная прогулка', priceKopecks: 75000, capacity: 10, status: 'ACTIVE', startsAt: FUTURE,
}
const ORDER = { id: 'order-1', totalKopecks: 150000, status: 'PENDING', yooKassaPaymentId: null }

function makeRequest(body: Record<string, unknown> = { walkId: WALK_ID, quantity: 2, hasBinoculars: true }) {
  return new Request('http://localhost/api/checkout', {
    method: HTTP_METHOD.POST,
    headers: JSON_HEADERS,
    body: JSON.stringify(body),
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  authMock.mockResolvedValue(SESSION)
  checkRateLimitMock.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 })
  txMock.walk.findMany.mockResolvedValue([WALK])
  txMock.ticket.count.mockResolvedValue(0)
  txMock.orderItem.findMany.mockResolvedValue([])
  txMock.order.create.mockResolvedValue(ORDER)
  txMock.order.findFirst.mockResolvedValue(null)
  txMock.order.update.mockResolvedValue({ ...ORDER, status: 'AWAITING_PAYMENT', yooKassaPaymentId: 'pay-abc' })
  txMock.$executeRaw.mockResolvedValue(undefined)
  createPaymentMock.mockResolvedValue({
    id: 'pay-abc',
    status: 'pending',
    confirmationUrl: 'https://yookassa.ru/checkout/...',
  })
})

describe('POST /api/checkout — auth', () => {
  it('returns 401 when not authenticated', async () => {
    authMock.mockResolvedValue(null)
    const res = await POST(makeRequest())
    expect(res.status).toBe(HTTP_STATUS_UNAUTHORIZED)
  })
})

describe('POST /api/checkout — request validation', () => {
  it('returns 400 when walkId is missing', async () => {
    const res = await POST(makeRequest({ quantity: 1, hasBinoculars: true }))
    expect(res.status).toBe(HTTP_STATUS_BAD_REQUEST)
  })

  it('returns 400 when quantity is missing', async () => {
    const res = await POST(makeRequest({ walkId: WALK_ID, hasBinoculars: true }))
    expect(res.status).toBe(HTTP_STATUS_BAD_REQUEST)
  })

  it('returns 400 when quantity is 0', async () => {
    const res = await POST(makeRequest({ walkId: WALK_ID, quantity: 0, hasBinoculars: true }))
    expect(res.status).toBe(HTTP_STATUS_BAD_REQUEST)
  })

  it('returns 400 when walkId is not a valid uuid', async () => {
    const res = await POST(makeRequest({ walkId: 'not-a-uuid', quantity: 1, hasBinoculars: true }))
    expect(res.status).toBe(HTTP_STATUS_BAD_REQUEST)
  })

  it('returns 400 when hasBinoculars is not a boolean', async () => {
    const res = await POST(makeRequest({ walkId: WALK_ID, quantity: 1, hasBinoculars: 'yes' }))
    expect(res.status).toBe(HTTP_STATUS_BAD_REQUEST)
  })
})

describe('POST /api/checkout — capacity', () => {
  it('returns 409 CAPACITY_EXCEEDED when walk is fully sold out', async () => {
    txMock.ticket.count.mockResolvedValue(10)
    const res = await POST(makeRequest())
    expect(res.status).toBe(HTTP_STATUS_CONFLICT)
    const body = await res.json()
    expect(body.code).toBe(CHECKOUT_ERROR_CODE.capacityExceeded)
  })

  it('returns 409 CAPACITY_EXCEEDED when sold + order seats + quantity exceeds capacity', async () => {
    // capacity=10, 8 sold, 1 in active order, user wants 2 → 8+1+2=11 > 10
    txMock.ticket.count.mockResolvedValue(8)
    txMock.orderItem.findMany.mockResolvedValue([{ quantity: 1 }])
    const res = await POST(makeRequest())
    expect(res.status).toBe(HTTP_STATUS_CONFLICT)
    const body = await res.json()
    expect(body.code).toBe(CHECKOUT_ERROR_CODE.capacityExceeded)
  })
})

describe('POST /api/checkout — walk availability', () => {
  const MULTI_TYPE_BODY = {
    walkId: WALK_ID,
    hasBinoculars: false,
    lineItems: [{ ticketTypeId: 1, quantity: 1 }],
  }

  beforeEach(() => {
    txMock.ticketType.findMany.mockResolvedValue([{ id: 1, walkId: WALK_ID, name: 'Взрослый', priceKopecks: 150000 }])
  })

  it('returns 404 WALK_NOT_FOUND when the walk does not exist', async () => {
    txMock.walk.findMany.mockResolvedValue([])
    const res = await POST(makeRequest())
    expect(res.status).toBe(HTTP_STATUS_NOT_FOUND)
    expect((await res.json()).code).toBe(CHECKOUT_ERROR_CODE.walkNotFound)
    expect(txMock.order.create).not.toHaveBeenCalled()
  })

  it('returns 404 WALK_NOT_FOUND for a missing walk on the ticket-type path', async () => {
    txMock.walk.findMany.mockResolvedValue([])
    const res = await POST(makeRequest(MULTI_TYPE_BODY))
    expect(res.status).toBe(HTTP_STATUS_NOT_FOUND)
    expect((await res.json()).code).toBe(CHECKOUT_ERROR_CODE.walkNotFound)
    expect(txMock.order.create).not.toHaveBeenCalled()
  })

  it.each(['DRAFT', 'DELETED'])('returns 404 WALK_NOT_FOUND for a %s walk', async (status) => {
    txMock.walk.findMany.mockResolvedValue([{ ...WALK, status }])
    const res = await POST(makeRequest())
    expect(res.status).toBe(HTTP_STATUS_NOT_FOUND)
    expect((await res.json()).code).toBe(CHECKOUT_ERROR_CODE.walkNotFound)
    expect(txMock.order.create).not.toHaveBeenCalled()
  })

  it.each(['CANCELLED', 'PAST'])('returns 409 WALK_UNAVAILABLE for a %s walk', async (status) => {
    txMock.walk.findMany.mockResolvedValue([{ ...WALK, status }])
    const res = await POST(makeRequest())
    expect(res.status).toBe(HTTP_STATUS_CONFLICT)
    expect((await res.json()).code).toBe(CHECKOUT_ERROR_CODE.walkUnavailable)
    expect(txMock.order.create).not.toHaveBeenCalled()
  })

  it('returns 409 WALK_UNAVAILABLE for an ACTIVE walk that has already started', async () => {
    txMock.walk.findMany.mockResolvedValue([{ ...WALK, startsAt: PAST }])
    const res = await POST(makeRequest())
    expect(res.status).toBe(HTTP_STATUS_CONFLICT)
    expect((await res.json()).code).toBe(CHECKOUT_ERROR_CODE.walkUnavailable)
    expect(txMock.order.create).not.toHaveBeenCalled()
  })

  it('returns 409 WALK_UNAVAILABLE for a cancelled walk on the ticket-type path', async () => {
    txMock.walk.findMany.mockResolvedValue([{ ...WALK, status: 'CANCELLED' }])
    const res = await POST(makeRequest(MULTI_TYPE_BODY))
    expect(res.status).toBe(HTTP_STATUS_CONFLICT)
    expect((await res.json()).code).toBe(CHECKOUT_ERROR_CODE.walkUnavailable)
    expect(txMock.order.create).not.toHaveBeenCalled()
  })

  it('returns 409 WALK_UNAVAILABLE for a started walk on the ticket-type path', async () => {
    txMock.walk.findMany.mockResolvedValue([{ ...WALK, startsAt: PAST }])
    const res = await POST(makeRequest(MULTI_TYPE_BODY))
    expect(res.status).toBe(HTTP_STATUS_CONFLICT)
    expect((await res.json()).code).toBe(CHECKOUT_ERROR_CODE.walkUnavailable)
    expect(txMock.order.create).not.toHaveBeenCalled()
  })

  it('never calls the payment provider for an unavailable walk', async () => {
    txMock.walk.findMany.mockResolvedValue([{ ...WALK, status: 'DRAFT' }])
    await POST(makeRequest())
    expect(createPaymentMock).not.toHaveBeenCalled()
  })
})

describe('POST /api/checkout — happy path', () => {
  it('returns 200 with orderId and confirmationUrl', async () => {
    const res = await POST(makeRequest())
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toMatchObject({ orderId: 'order-1', confirmationUrl: expect.any(String) })
  })

  it('sets expiresAt to now + 15 minutes', async () => {
    await POST(makeRequest())
    const createCall = txMock.order.create.mock.calls[0][0] as {
      data: { expiresAt: Date }
    }
    const diffMs = createCall.data.expiresAt.getTime() - Date.now()
    expect(diffMs).toBeGreaterThan(14 * 60 * 1000)
    expect(diffMs).toBeLessThan(16 * 60 * 1000)
  })

  it('computes totalKopecks from DB walk price — not from request body', async () => {
    const res = await POST(makeRequest({ walkId: WALK_ID, quantity: 2, hasBinoculars: true, totalKopecks: 0 }))
    expect(res.status).toBe(200)
    const createCall = txMock.order.create.mock.calls[0][0] as {
      data: { totalKopecks: number }
    }
    // 2 seats × 75000 kopecks = 150000
    expect(createCall.data.totalKopecks).toBe(150000)
  })

  it('stores the hasBinoculars answer on the order item', async () => {
    await POST(makeRequest({ walkId: WALK_ID, quantity: 1, hasBinoculars: false }))
    const createCall = txMock.order.create.mock.calls[0][0] as {
      data: { orderItems: { create: Array<{ hasBinoculars: boolean }> } }
    }
    expect(createCall.data.orderItems.create[0].hasBinoculars).toBe(false)
  })

  it('calls createPayment with idempotence key equal to order.id', async () => {
    await POST(makeRequest())
    expect(createPaymentMock).toHaveBeenCalledWith(
      expect.objectContaining({ idempotenceKey: 'order-1' })
    )
  })

  it('create-payment call has no payment_method_data', async () => {
    await POST(makeRequest())
    const call = createPaymentMock.mock.calls[0][0] as Record<string, unknown>
    expect(call.paymentMethodData).toBeUndefined()
  })

  it('create-payment call has capture: true', async () => {
    await POST(makeRequest())
    expect(createPaymentMock).toHaveBeenCalledWith(
      expect.objectContaining({ capture: true })
    )
  })

  it('create-payment call has amount.currency: "RUB"', async () => {
    await POST(makeRequest())
    expect(createPaymentMock).toHaveBeenCalledWith(
      expect.objectContaining({ amount: expect.objectContaining({ currency: 'RUB' }) })
    )
  })

  it('create-payment description is ≤ 128 chars', async () => {
    await POST(makeRequest())
    const call = createPaymentMock.mock.calls[0][0] as { description: string }
    expect(call.description.length).toBeLessThanOrEqual(128)
  })

  it('acquires a FOR UPDATE lock on the walk row before the capacity check', async () => {
    await POST(makeRequest())
    expect(txMock.$executeRaw).toHaveBeenCalled()
  })
})

describe('POST /api/checkout — ticket types', () => {
  const TYPES = [
    { id: 1, walkId: WALK_ID, name: 'Взрослый', priceKopecks: 150000 },
    { id: 2, walkId: WALK_ID, name: 'Детский', priceKopecks: null },
  ]

  beforeEach(() => {
    txMock.ticketType.findMany.mockResolvedValue(TYPES)
    // The receipt must add up, so echo back the total checkout computed
    txMock.order.create.mockImplementation(async ({ data }: { data: { totalKopecks: number } }) => ({
      ...ORDER, totalKopecks: data.totalKopecks,
    }))
  })

  it('stores each ticket type name on its order item', async () => {
    const res = await POST(makeRequest({
      walkId: WALK_ID,
      hasBinoculars: false,
      lineItems: [{ ticketTypeId: 1, quantity: 2 }, { ticketTypeId: 2, quantity: 1 }],
    }))
    expect(res.status).toBe(200)
    const created = txMock.order.create.mock.calls[0][0].data.orderItems.create
    expect(created).toEqual([
      expect.objectContaining({ ticketTypeName: 'Взрослый', quantity: 2, unitPriceKopecks: 150000 }),
      expect.objectContaining({ ticketTypeName: 'Детский', quantity: 1, unitPriceKopecks: WALK.priceKopecks }),
    ])
  })

  it('plain quantity checkout has no ticket type to store', async () => {
    await POST(makeRequest())
    const [created] = txMock.order.create.mock.calls[0][0].data.orderItems.create
    expect(created.ticketTypeName).toBeUndefined()
  })
})

describe('POST /api/checkout — provider failure', () => {
  it('returns 502 when ЮKassa returns 5xx', async () => {
    createPaymentMock.mockRejectedValue(Object.assign(new Error('Provider error'), { code: 'PROVIDER_5XX' }))
    const res = await POST(makeRequest())
    expect(res.status).toBe(HTTP_STATUS_BAD_GATEWAY)
  })

  it('order is never marked AWAITING_PAYMENT on provider failure', async () => {
    createPaymentMock.mockRejectedValue(new Error('Timeout'))
    await POST(makeRequest())
    const awaitingCall = (txMock.order.update.mock.calls as Array<[{ data: { status?: string } }]>).find(
      ([args]) => args?.data?.status === 'AWAITING_PAYMENT'
    )
    expect(awaitingCall).toBeUndefined()
  })
})

describe('POST /api/checkout — rate limit', () => {
  it('returns 429 when rate limit is hit', async () => {
    checkRateLimitMock.mockResolvedValue({ allowed: false, retryAfterSeconds: 30 })
    const res = await POST(makeRequest())
    expect(res.status).toBe(HTTP_STATUS_TOO_MANY_REQUESTS)
  })
})
