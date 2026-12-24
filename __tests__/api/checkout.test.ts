import { describe, it, expect, vi, beforeEach } from 'vitest'

const { authMock, checkRateLimitMock, envMock, axiosRequest, logError } = vi.hoisted(() => ({
  authMock: vi.fn(),
  checkRateLimitMock: vi.fn(),
  envMock: {
    ROBOKASSA_MODE: 'live' as 'stub' | 'test' | 'live',
    ROBOKASSA_MERCHANT_LOGIN: 'shop-login',
    ROBOKASSA_PASSWORD1: 'password-one',
    ROBOKASSA_PASSWORD2: 'password-two',
    ROBOKASSA_HASH_ALGORITHM: 'md5',
    ROBOKASSA_RECEIPT_ENABLED: true,
    ROBOKASSA_RECEIPT_TAX: 'none',
    APP_URL: 'http://localhost:3000',
  },
  axiosRequest: vi.fn(),
  logError: vi.fn(),
}))

const txMock = {
  walk: { findMany: vi.fn() },
  ticketType: { findMany: vi.fn() },
  ticket: { count: vi.fn() },
  orderItem: { findMany: vi.fn() },
  order: { create: vi.fn(), findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
  $executeRaw: vi.fn(),
}
const prismaMock = {
  $transaction: vi.fn().mockImplementation(async (cb: (tx: typeof txMock) => unknown) => cb(txMock)),
}

vi.mock('@/lib/auth', () => ({ auth: authMock }))
vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))
vi.mock('@/lib/rateLimit', () => ({ checkRateLimit: checkRateLimitMock }))
vi.mock('@/lib/env', () => ({ env: envMock }))
// SC12: checkout must make no outbound HTTP — any axios client created anywhere records its calls here.
vi.mock('axios', () => {
  const client = { get: axiosRequest, post: axiosRequest, request: axiosRequest }
  return { default: { create: () => client, ...client } }
})
vi.mock('@/lib/appLogger', () => ({
  createAppLogger: () => ({ error: logError, warn: vi.fn(), info: vi.fn(), debug: vi.fn() }),
}))

import { POST } from '@/app/api/checkout/route'
import { signStartPayment } from '@/lib/payments/robokassa/signature'
import { ROBOKASSA_STUB_MERCHANT_LOGIN } from '@/lib/payments/robokassa/stub'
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
const ORDER = {
  id: 'order-1',
  totalKopecks: 150000,
  status: 'PENDING',
  paymentInvId: BigInt(101),
  expiresAt: new Date(Date.now() + 15 * 60 * 1000),
}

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
  txMock.order.update.mockResolvedValue({ ...ORDER, status: 'AWAITING_PAYMENT' })
  txMock.order.updateMany.mockResolvedValue({ count: 1 })
  txMock.$executeRaw.mockResolvedValue(undefined)
  envMock.ROBOKASSA_MODE = 'live'
  envMock.ROBOKASSA_RECEIPT_ENABLED = true
})

const awaitingUpdates = () =>
  (txMock.order.update.mock.calls as Array<[{ data: { status?: string } }]>).filter(
    ([args]) => args?.data?.status === 'AWAITING_PAYMENT',
  )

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

  it('never starts a payment for an unavailable walk', async () => {
    txMock.walk.findMany.mockResolvedValue([{ ...WALK, status: 'DRAFT' }])
    const res = await POST(makeRequest())
    expect(await res.json()).not.toHaveProperty('payment')
    expect(awaitingUpdates()).toHaveLength(0)
  })
})

describe('POST /api/checkout — Robokassa payment params (SC11)', () => {
  it('returns 200 with orderId and the signed StartPayment params', async () => {
    const res = await POST(makeRequest())
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toMatchObject({
      orderId: 'order-1',
      payment: {
        mode: 'live',
        params: {
          MerchantLogin: 'shop-login',
          OutSum: '1500.00',
          InvId: '101',
          Shp_orderId: 'order-1',
          Email: 'a@test.com',
          Culture: 'ru',
        },
      },
    })
    expect(body).not.toHaveProperty('confirmationToken')
    expect(body).not.toHaveProperty('confirmationUrl')
    expect(body.payment).not.toHaveProperty('stubUrl')
  })

  it('the signature verifies with password #1 over the receipt and Shp_orderId', async () => {
    const { payment } = await (await POST(makeRequest())).json()
    expect(payment.params.SignatureValue).toBe(
      signStartPayment({
        login: 'shop-login',
        outSum: '1500.00',
        invId: '101',
        receipt: payment.params.Receipt,
        password1: 'password-one',
        shp: { Shp_orderId: 'order-1' },
      }),
    )
  })

  it('marks the order AWAITING_PAYMENT once, without any provider payment id', async () => {
    await POST(makeRequest())
    expect(awaitingUpdates()).toHaveLength(1)
    const [[args]] = awaitingUpdates()
    expect(args).toEqual({ where: { id: 'order-1' }, data: { status: 'AWAITING_PAYMENT' } })
  })

  it('stub mode adds the dev stub iframe URL with the invoice, order and amount', async () => {
    envMock.ROBOKASSA_MODE = 'stub'
    const { payment } = await (await POST(makeRequest())).json()
    expect(payment.mode).toBe('stub')
    expect(payment.params.MerchantLogin).toBe(ROBOKASSA_STUB_MERCHANT_LOGIN)
    expect(payment.stubUrl).toBe('/dev/robokassa/101?orderId=order-1&amount=1500.00')
  })

  it('test mode sends IsTest=1 and no stub URL', async () => {
    envMock.ROBOKASSA_MODE = 'test'
    const { payment } = await (await POST(makeRequest())).json()
    expect(payment.mode).toBe('test')
    expect(payment.params.IsTest).toBe('1')
    expect(payment).not.toHaveProperty('stubUrl')
  })
})

describe('POST /api/checkout — no outbound HTTP (SC12)', () => {
  it.each(['stub', 'test', 'live'] as const)('%s mode: neither axios nor fetch is called', async (mode) => {
    envMock.ROBOKASSA_MODE = mode
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    try {
      const res = await POST(makeRequest())
      expect(res.status).toBe(200)
      expect((await res.json()).payment.mode).toBe(mode)
      expect(axiosRequest).not.toHaveBeenCalled()
      expect(fetchSpy).not.toHaveBeenCalled()
    } finally {
      fetchSpy.mockRestore()
    }
  })
})

describe('POST /api/checkout — invoice numbers (SC15)', () => {
  it('each order sends its own paymentInvId', async () => {
    txMock.order.create
      .mockResolvedValueOnce({ ...ORDER, id: 'order-1', paymentInvId: BigInt(101) })
      .mockResolvedValueOnce({ ...ORDER, id: 'order-2', paymentInvId: BigInt(102) })
    const first = await (await POST(makeRequest())).json()
    const second = await (await POST(makeRequest())).json()
    expect(first.payment.params.InvId).toBe('101')
    expect(second.payment.params.InvId).toBe('102')
  })

  it('the invoice number comes from the database, never from the request body', async () => {
    const { payment } = await (await POST(makeRequest({ walkId: WALK_ID, quantity: 2, hasBinoculars: true, paymentInvId: 1 }))).json()
    expect(payment.params.InvId).toBe('101')
    const createCall = txMock.order.create.mock.calls[0][0] as { data: Record<string, unknown> }
    expect(createCall.data).not.toHaveProperty('paymentInvId')
  })
})

describe('POST /api/checkout — happy path', () => {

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

  it('the payment description is ≤ 100 chars', async () => {
    const { payment } = await (await POST(makeRequest())).json()
    expect(payment.params.Description.length).toBeLessThanOrEqual(100)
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

describe('POST /api/checkout — payment params cannot be built (SC13)', () => {
  // The receipt lines (2 × 750.00) do not add up to the stored total: the receipt builder throws.
  beforeEach(() => {
    txMock.order.create.mockResolvedValue({ ...ORDER, totalKopecks: 1 })
  })

  it('returns 502 PAYMENT_PROVIDER_UNAVAILABLE', async () => {
    const res = await POST(makeRequest())
    expect(res.status).toBe(HTTP_STATUS_BAD_GATEWAY)
    expect(await res.json()).toEqual({ code: 'PAYMENT_PROVIDER_UNAVAILABLE' })
  })

  it('releases the seat hold (PENDING → FAILED)', async () => {
    await POST(makeRequest())
    expect(txMock.order.updateMany).toHaveBeenCalledWith({ where: { id: 'order-1', status: 'PENDING' }, data: { status: 'FAILED' } })
  })

  it('never marks the order AWAITING_PAYMENT', async () => {
    await POST(makeRequest())
    expect(awaitingUpdates()).toHaveLength(0)
  })

  it('logs «Robokassa create payment failed»', async () => {
    await POST(makeRequest())
    expect(logError).toHaveBeenCalledWith('Robokassa create payment failed', expect.objectContaining({ err: expect.any(Error) }))
  })

  it('sends no Receipt and still succeeds when receipts are disabled', async () => {
    envMock.ROBOKASSA_RECEIPT_ENABLED = false
    const res = await POST(makeRequest())
    expect(res.status).toBe(200)
    expect((await res.json()).payment.params).not.toHaveProperty('Receipt')
  })
})

describe('POST /api/checkout — rate limit', () => {
  it('returns 429 when rate limit is hit', async () => {
    checkRateLimitMock.mockResolvedValue({ allowed: false, retryAfterSeconds: 30 })
    const res = await POST(makeRequest())
    expect(res.status).toBe(HTTP_STATUS_TOO_MANY_REQUESTS)
  })
})
