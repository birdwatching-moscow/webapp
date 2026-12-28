import { describe, it, expect, vi, beforeEach } from 'vitest'

// walk-all-tickets SC3–SC5: getWalkPurchases lists every order item of the walk.

const { authMock, prismaMock } = vi.hoisted(() => ({
  authMock: vi.fn(),
  prismaMock: { orderItem: { findMany: vi.fn() }, walk: { findFirst: vi.fn() } },
}))

vi.mock('@/lib/auth', () => ({ auth: authMock }))
vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))

import { getWalkPurchases } from '@/app/admin/walks/_actions'

const FUTURE = new Date(Date.now() + 10 * 60_000)
const PAST = new Date(Date.now() - 10 * 60_000)

const item = (over: {
  status?: string
  expiresAt?: Date
  quantity?: number
  unitPriceKopecks?: number
  paymentIssue?: string | null
  paymentIssueResolvedAt?: Date | null
  id?: string
} = {}) => ({
  quantity: over.quantity ?? 1,
  unitPriceKopecks: over.unitPriceKopecks ?? 150_000,
  ticketTypeName: 'Взрослый',
  hasBinoculars: true,
  order: {
    id: over.id ?? 'order-1',
    status: over.status ?? 'PAID',
    createdAt: new Date('2026-12-01T10:00:00Z'),
    paidAt: over.status === 'PAID' || over.status === undefined ? new Date('2026-12-01T10:05:00Z') : null,
    expiresAt: over.expiresAt ?? FUTURE,
    paymentIssue: over.paymentIssue ?? null,
    paymentIssueResolvedAt: over.paymentIssueResolvedAt ?? null,
    user: { name: 'Анна', email: 'anna@test.com' },
  },
})

beforeEach(() => {
  vi.clearAllMocks()
  authMock.mockResolvedValue({ user: { id: 'a', role: 'ADMIN' } })
  prismaMock.walk.findFirst.mockResolvedValue({ capacity: 12 })
  prismaMock.orderItem.findMany.mockResolvedValue([])
})

describe('getWalkPurchases — access (SC3)', () => {
  it('rejects a non-admin before any query', async () => {
    authMock.mockResolvedValue({ user: { id: 'u', role: 'USER' } })
    await expect(getWalkPurchases('walk-1')).rejects.toThrow('Недостаточно прав')
    expect(prismaMock.orderItem.findMany).not.toHaveBeenCalled()
    expect(prismaMock.walk.findFirst).not.toHaveBeenCalled()
  })
})

describe('getWalkPurchases — query (SC4)', () => {
  it('reads order items of this walk with select only, newest order first', async () => {
    await getWalkPurchases('walk-1')
    const args = prismaMock.orderItem.findMany.mock.calls[0][0]
    expect(args.where).toEqual({ walkId: 'walk-1' })
    expect(args.include).toBeUndefined()
    expect(args.select).toBeDefined()
    expect(args.orderBy).toEqual({ order: { createdAt: 'desc' } })
  })

  it('selects the buyer through the order, not every user field', async () => {
    await getWalkPurchases('walk-1')
    const { select } = prismaMock.orderItem.findMany.mock.calls[0][0]
    expect(select.order.select.user).toEqual({ select: { name: true, email: true } })
  })
})

describe('getWalkPurchases — rows (SC5)', () => {
  it('returns the walk capacity', async () => {
    expect((await getWalkPurchases('walk-1')).capacity).toBe(12)
  })

  it('maps one row per order item with amount = unit × quantity', async () => {
    prismaMock.orderItem.findMany.mockResolvedValue([item({ quantity: 3, unitPriceKopecks: 150_000, id: 'o-3' })])
    const { rows } = await getWalkPurchases('walk-1')
    expect(rows).toEqual([
      expect.objectContaining({
        orderId: 'o-3',
        buyerName: 'Анна',
        buyerEmail: 'anna@test.com',
        ticketTypeName: 'Взрослый',
        quantity: 3,
        amountKopecks: 450_000,
        orderStatus: 'PAID',
        state: 'paid',
        hasBinoculars: true,
        createdAt: '2026-12-01T10:00:00.000Z',
        paidAt: '2026-12-01T10:05:00.000Z',
      }),
    ])
  })

  it('computes state: running hold → held, ended hold → failed, FAILED → failed', async () => {
    prismaMock.orderItem.findMany.mockResolvedValue([
      item({ status: 'AWAITING_PAYMENT', expiresAt: FUTURE, id: 'held' }),
      item({ status: 'PENDING', expiresAt: PAST, id: 'stale' }),
      item({ status: 'FAILED', id: 'failed' }),
    ])
    const { rows } = await getWalkPurchases('walk-1')
    expect(rows.map(r => [r.orderId, r.state])).toEqual([['held', 'held'], ['stale', 'failed'], ['failed', 'failed']])
    expect(rows[0].expiresAt).toBe(FUTURE.toISOString())
  })

  it('needsCheck only for an unresolved payment issue', async () => {
    prismaMock.orderItem.findMany.mockResolvedValue([
      item({ paymentIssue: 'Oversold', id: 'open' }),
      item({ paymentIssue: 'Oversold', paymentIssueResolvedAt: new Date(), id: 'resolved' }),
      item({ id: 'clean' }),
    ])
    const { rows } = await getWalkPurchases('walk-1')
    expect(rows.map(r => [r.orderId, r.needsCheck])).toEqual([['open', true], ['resolved', false], ['clean', false]])
  })
})
