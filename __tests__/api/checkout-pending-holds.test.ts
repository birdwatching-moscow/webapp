import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Stateful fake of the few Prisma calls checkout makes, so the hold logic is tested by behaviour
// (who gets the last seat) and not only by query shape.

type FakeOrder = { id: string; status: string; expiresAt: Date; items: { walkId: string; quantity: number }[] }
type StatusFilter = string | { in: string[] }

const { authMock, createPaymentMock, log, state, tx, prismaMock } = vi.hoisted(() => {
  const s = { tickets: 0, orders: [] as FakeOrder[], nextId: 1 }
  const matchesStatus = (status: string, filter: StatusFilter | undefined) =>
    filter === undefined || (typeof filter === 'string' ? status === filter : filter.in.includes(status))

  const t = {
    walk: { findMany: vi.fn() },
    ticketType: { findMany: vi.fn() },
    ticket: { count: vi.fn(async () => s.tickets) },
    orderItem: {
      findMany: vi.fn(async ({ where }: { where: { walkId: string; order?: { status?: StatusFilter; expiresAt?: { gt: Date } } } }) =>
        s.orders
          .filter(o => matchesStatus(o.status, where.order?.status))
          .filter(o => !where.order?.expiresAt || o.expiresAt > where.order.expiresAt.gt)
          .flatMap(o => o.items.filter(i => i.walkId === where.walkId).map(i => ({ quantity: i.quantity })))),
    },
    order: {
      create: vi.fn(async ({ data }: { data: { status: string; expiresAt: Date; totalKopecks: number; orderItems: { create: { walkId?: string; quantity: number }[] } } }) => {
        const id = `order-${s.nextId++}`
        s.orders.push({
          id,
          status: data.status,
          expiresAt: data.expiresAt,
          items: data.orderItems.create.map(i => ({ walkId: i.walkId ?? WALK_ID_CONST, quantity: i.quantity })),
        })
        return { id, totalKopecks: data.totalKopecks, status: data.status, yooKassaPaymentId: null }
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: { status?: string } }) => {
        const order = s.orders.find(o => o.id === where.id)
        if (order && data.status) order.status = data.status
        return order
      }),
      updateMany: vi.fn(async ({ where, data }: { where: { id: string; status?: string }; data: { status: string } }) => {
        const hits = s.orders.filter(o => o.id === where.id && (!where.status || o.status === where.status))
        hits.forEach(o => { o.status = data.status })
        return { count: hits.length }
      }),
      findFirst: vi.fn(async () => null),
    },
    $executeRaw: vi.fn(async () => 1),
  }
  const WALK_ID_CONST = '00000000-0000-4000-8000-000000000000'
  return {
    authMock: vi.fn(),
    createPaymentMock: vi.fn(),
    log: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
    state: s,
    tx: t,
    prismaMock: { $transaction: vi.fn(async (cb: (x: typeof t) => unknown) => cb(t)) },
  }
})

vi.mock('@/lib/auth', () => ({ auth: authMock }))
vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))
vi.mock('@/lib/rateLimit', () => ({ checkRateLimit: vi.fn(async () => ({ allowed: true, retryAfterSeconds: 0 })) }))
vi.mock('@/lib/payments/yookassa', () => ({ createPayment: createPaymentMock }))
vi.mock('@/lib/appLogger', () => ({ createAppLogger: () => log }))

import { POST } from '@/app/api/checkout/route'
import { HOLDING_ORDER_STATUSES } from '@/lib/orderStatus'
import { CHECKOUT_ERROR_CODE } from '@/types/checkout'
import { HTTP_METHOD, JSON_HEADERS, HTTP_STATUS_BAD_GATEWAY, HTTP_STATUS_CONFLICT } from '@/lib/constants'

const WALK_ID = '00000000-0000-4000-8000-000000000000'
const CAPACITY = 10
const WALK_STARTS_IN_MS = 24 * 60 * 60 * 1000
const WALK = {
  id: WALK_ID, title: 'Лесная прогулка', priceKopecks: 75000, capacity: CAPACITY,
  status: 'ACTIVE', startsAt: new Date(Date.now() + WALK_STARTS_IN_MS),
}
const TYPES = [{ id: 1, walkId: WALK_ID, name: 'Взрослый', priceKopecks: 75000 }]
const MINUTE = 60_000

const single = (quantity = 1) => ({ walkId: WALK_ID, quantity, hasBinoculars: false })
const multi = (quantity = 1) => ({ walkId: WALK_ID, hasBinoculars: false, lineItems: [{ ticketTypeId: 1, quantity }] })

const post = (body: Record<string, unknown>) =>
  POST(new Request('http://localhost/api/checkout', { method: HTTP_METHOD.POST, headers: JSON_HEADERS, body: JSON.stringify(body) }))

const addOrder = (status: string, quantity: number, expiresInMinutes: number) => {
  state.orders.push({
    id: `existing-${state.orders.length}`,
    status,
    expiresAt: new Date(Date.now() + expiresInMinutes * MINUTE),
    items: [{ walkId: WALK_ID, quantity }],
  })
}

const failedWrites = () =>
  tx.order.updateMany.mock.calls.filter(([args]) => (args as { data: { status: string } }).data.status === 'FAILED')

beforeEach(() => {
  vi.clearAllMocks()
  state.tickets = 0
  state.orders = []
  state.nextId = 1
  authMock.mockResolvedValue({ user: { id: 'user-1', email: 'a@test.com', name: 'A', role: 'USER' } })
  tx.walk.findMany.mockResolvedValue([WALK])
  tx.ticketType.findMany.mockResolvedValue(TYPES)
  createPaymentMock.mockImplementation(async ({ idempotenceKey }: { idempotenceKey: string }) => ({
    id: `pay-${idempotenceKey}`, status: 'pending', confirmationToken: 'ct',
  }))
})

describe.each([['single-type', single], ['multi-type', multi]])('%s checkout — PENDING orders hold seats', (_name, body) => {
  it('SC-1/SC-2: an unexpired PENDING order takes the last seat → 409, no new order', async () => {
    state.tickets = 9
    addOrder('PENDING', 1, 10)
    const res = await post(body(1))
    expect(res.status).toBe(HTTP_STATUS_CONFLICT)
    expect((await res.json()).code).toBe(CHECKOUT_ERROR_CODE.capacityExceeded)
    expect(tx.order.create).not.toHaveBeenCalled()
  })

  it('SC-3: the hold query uses HOLDING_ORDER_STATUSES and expiresAt, selecting only quantity', async () => {
    await post(body(1))
    expect(tx.orderItem.findMany).toHaveBeenCalledWith({
      where: { walkId: WALK_ID, order: { status: { in: [...HOLDING_ORDER_STATUSES] }, expiresAt: { gt: expect.any(Date) } } },
      select: { quantity: true },
    })
  })

  it.each([
    ['PAID', 10],
    ['FAILED', 10],
    ['EXPIRED', 10],
    ['PENDING', -1],
    ['AWAITING_PAYMENT', -1],
  ])('SC-4: a %s order (expires in %i min) is not counted', async (status, expiresIn) => {
    state.tickets = 9
    addOrder(status, 1, expiresIn)
    expect((await post(body(1))).status).toBe(200)
  })

  it('SC-6: the walk lock comes before the ticket count and the hold query', async () => {
    await post(body(1))
    const lockOrder = tx.$executeRaw.mock.invocationCallOrder[0]
    expect(lockOrder).toBeLessThan(tx.ticket.count.mock.invocationCallOrder[0])
    expect(lockOrder).toBeLessThan(tx.orderItem.findMany.mock.invocationCallOrder[0])
  })
})

describe('SC-5: two checkouts for the last seat', () => {
  it('the first gets it, the second gets 409 while the first is still PENDING', async () => {
    state.tickets = 9
    // Payment creation of the first buyer is still in flight: its order stays PENDING.
    let releaseFirstPayment!: () => void
    createPaymentMock.mockImplementationOnce(({ idempotenceKey }: { idempotenceKey: string }) =>
      new Promise(resolve => { releaseFirstPayment = () => resolve({ id: `pay-${idempotenceKey}`, status: 'pending', confirmationToken: 'ct' }) }))

    const first = post(single(1))
    await vi.waitFor(() => expect(createPaymentMock).toHaveBeenCalledTimes(1))
    const second = await post(single(1))
    releaseFirstPayment()

    expect((await first).status).toBe(200)
    expect(second.status).toBe(HTTP_STATUS_CONFLICT)
    expect(tx.order.create).toHaveBeenCalledTimes(1)
  })
})

describe('SC-7: one list of hold statuses', () => {
  it('HOLDING_ORDER_STATUSES is PENDING and AWAITING_PAYMENT', () => {
    expect([...HOLDING_ORDER_STATUSES]).toEqual(['PENDING', 'AWAITING_PAYMENT'])
  })

  it('route.ts uses it and has no AWAITING_PAYMENT literal in a query filter', () => {
    const source = readFileSync(join(process.cwd(), 'app', 'api', 'checkout', 'route.ts'), 'utf8')
    expect(source).toContain('HOLDING_ORDER_STATUSES')
    expect(source).not.toMatch(/order:\s*\{\s*status:\s*'AWAITING_PAYMENT'/)
  })
})

describe('SC-8/SC-9: a failed payment creation releases the hold', () => {
  it('marks the PENDING order FAILED (guarded by status) and a retry gets the seat', async () => {
    state.tickets = 9
    createPaymentMock.mockRejectedValueOnce(Object.assign(new Error('Provider error'), { code: 'PROVIDER_5XX' }))

    const res = await post(single(1))
    expect(res.status).toBe(HTTP_STATUS_BAD_GATEWAY)
    expect((await res.json()).code).toBe('PAYMENT_PROVIDER_UNAVAILABLE')
    expect(failedWrites()).toHaveLength(1)
    expect(failedWrites()[0][0]).toMatchObject({ where: { id: 'order-1', status: 'PENDING' }, data: { status: 'FAILED' } })

    expect((await post(single(1))).status).toBe(200)
  })

  it('still answers 502 and logs when the release itself fails', async () => {
    createPaymentMock.mockRejectedValueOnce(new Error('Timeout'))
    tx.order.updateMany.mockRejectedValueOnce(new Error('db down'))
    const res = await post(single(1))
    expect(res.status).toBe(HTTP_STATUS_BAD_GATEWAY)
    expect(log.error).toHaveBeenCalledWith(expect.stringContaining('release'), expect.anything())
  })
})

describe('SC-10: happy path unchanged', () => {
  it('200, no FAILED write, order becomes AWAITING_PAYMENT with the payment id', async () => {
    const res = await post(single(2))
    expect(res.status).toBe(200)
    expect(failedWrites()).toHaveLength(0)
    expect(createPaymentMock.mock.calls[0][0].idempotenceKey).toBe('order-1')
    expect(tx.order.update).toHaveBeenCalledWith({
      where: { id: 'order-1' },
      data: { status: 'AWAITING_PAYMENT', yooKassaPaymentId: 'pay-order-1' },
    })
    expect(state.orders[0].status).toBe('AWAITING_PAYMENT')
  })
})
