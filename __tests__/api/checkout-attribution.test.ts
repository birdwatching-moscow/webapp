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
import { ATTRIBUTION_COOKIE_NAME } from '@/lib/attribution/constants'
import { HTTP_METHOD, JSON_HEADERS } from '@/lib/constants'

const SESSION = { user: { id: 'user-1', email: 'a@test.com', name: 'A', role: 'USER' } }
const WALK_ID = '00000000-0000-4000-8000-000000000000'
const FUTURE = new Date(Date.now() + 24 * 60 * 60 * 1000)
const WALK = { id: WALK_ID, title: 'Лесная прогулка', priceKopecks: 75000, capacity: 10, status: 'ACTIVE', startsAt: FUTURE }
const ORDER = { id: 'order-1', totalKopecks: 150000, status: 'PENDING', yooKassaPaymentId: null }
const NONE = { source: null, medium: null, campaign: null, referrerHost: null }

const SINGLE = { walkId: WALK_ID, quantity: 2, hasBinoculars: true }
const MULTI = { walkId: WALK_ID, hasBinoculars: false, lineItems: [{ ticketTypeId: 1, quantity: 2 }] }

const bwSrc = (value: string) => `${ATTRIBUTION_COOKIE_NAME}=${encodeURIComponent(value)}`

const makeRequest = (body: Record<string, unknown>, cookie?: string) =>
  new Request('http://localhost/api/checkout', {
    method: HTTP_METHOD.POST,
    headers: cookie ? { ...JSON_HEADERS, cookie } : JSON_HEADERS,
    body: JSON.stringify(body),
  })

const createdData = () => txMock.order.create.mock.calls[0][0].data as Record<string, unknown>
const savedSource = () => {
  const d = createdData()
  return { source: d.source, medium: d.medium, campaign: d.campaign, referrerHost: d.referrerHost }
}

beforeEach(() => {
  vi.clearAllMocks()
  authMock.mockResolvedValue(SESSION)
  checkRateLimitMock.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 })
  txMock.walk.findMany.mockResolvedValue([WALK])
  txMock.ticketType.findMany.mockResolvedValue([{ id: 1, walkId: WALK_ID, name: 'Взрослый', priceKopecks: 75000 }])
  txMock.ticket.count.mockResolvedValue(0)
  txMock.orderItem.findMany.mockResolvedValue([])
  txMock.order.create.mockImplementation(async ({ data }: { data: { totalKopecks: number } }) => ({
    ...ORDER, totalKopecks: data.totalKopecks,
  }))
  txMock.order.findFirst.mockResolvedValue(null)
  txMock.order.update.mockResolvedValue({ ...ORDER, status: 'AWAITING_PAYMENT', yooKassaPaymentId: 'pay-abc' })
  txMock.$executeRaw.mockResolvedValue(undefined)
  createPaymentMock.mockResolvedValue({ id: 'pay-abc', status: 'pending', confirmationToken: 'tok' })
})

describe('checkout saves the source from bw_src (SC-11)', () => {
  it.each([['single type', SINGLE], ['several types', MULTI]])('%s order gets all four fields', async (_label, body) => {
    const res = await POST(makeRequest(body, `a=1; ${bwSrc('s=telegram&m=post&c=dekabr&r=t.me')}`))
    expect(res.status).toBe(200)
    expect(savedSource()).toEqual({ source: 'telegram', medium: 'post', campaign: 'dekabr', referrerHost: 't.me' })
  })
})

describe('checkout never fails because of bw_src (SC-12, SC-13)', () => {
  it('no cookie header → four nulls, same response', async () => {
    const res = await POST(makeRequest(SINGLE))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ orderId: 'order-1', confirmationToken: 'tok' })
    expect(savedSource()).toEqual(NONE)
  })

  it.each([
    ['bad encoding', 'bw_src=%'],
    ['5 KB value', bwSrc(`s=${'a'.repeat(5000)}`)],
    ['script', 'bw_src=s=<script>'],
    ['disallowed chars', bwSrc('s=ivan@mail.ru&m=a b')],
  ])('%s → four nulls, still 200', async (_label, cookie) => {
    const res = await POST(makeRequest(SINGLE, cookie))
    expect(res.status).toBe(200)
    expect(savedSource()).toEqual(NONE)
  })

  it('values are re-sanitised: s=UPPER&m=a b → source "upper", medium null', async () => {
    await POST(makeRequest(SINGLE, bwSrc('s=UPPER&m=a b')))
    expect(savedSource()).toEqual({ ...NONE, source: 'upper' })
  })
})
