import { describe, it, expect, vi, beforeEach } from 'vitest'

const { authMock, prismaMock, log, revalidatePathMock } = vi.hoisted(() => ({
  authMock: vi.fn(),
  prismaMock: { order: { updateMany: vi.fn(), findUnique: vi.fn() } },
  log: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
  revalidatePathMock: vi.fn(),
}))

vi.mock('@/lib/auth', () => ({ auth: authMock }))
vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))
vi.mock('@/lib/appLogger', () => ({ createAppLogger: () => log }))
vi.mock('next/cache', () => ({ revalidatePath: revalidatePathMock }))

import { resolvePaymentIssue } from '@/app/admin/orders/_actions'

const UUID = '3f2b8c1e-aaaa-4bbb-8ccc-1234567890ab'
const COMMENT = 'Вернули деньги покупателю в Robokassa'
const ISSUE = 'Oversold: walk walk-1 has 11 paid tickets for capacity 10'

const COPY = {
  forbidden: 'Нет доступа',
  notFound: 'Заказ не найден',
  noIssue: 'У этого заказа нет проблемы с оплатой',
  alreadyResolved: 'Уже отмечено решённым',
  generic: 'Не удалось сохранить, попробуйте ещё раз',
}

const form = (fields: Record<string, string>) => {
  const fd = new FormData()
  for (const [k, v] of Object.entries(fields)) fd.set(k, v)
  return fd
}
const resolve = (fields: Record<string, string> = { orderId: UUID, comment: `  ${COMMENT}  ` }) =>
  resolvePaymentIssue(null, form(fields))

const prismaUntouched = () => {
  expect(prismaMock.order.updateMany).not.toHaveBeenCalled()
  expect(prismaMock.order.findUnique).not.toHaveBeenCalled()
}
const auditCalls = () => log.warn.mock.calls.filter(([msg]) => msg === 'admin action: payment issue resolved')

beforeEach(() => {
  vi.clearAllMocks()
  authMock.mockResolvedValue({ user: { id: 'admin-1', role: 'ADMIN' } })
  prismaMock.order.updateMany.mockResolvedValue({ count: 1 })
  prismaMock.order.findUnique.mockResolvedValue(null)
})

describe('resolvePaymentIssue — permissions (SC-2)', () => {
  it.each([['no session', null], ['USER', { user: { id: 'u-1', role: 'USER' } }]])('%s → «Нет доступа», nothing touched', async (_l, session) => {
    authMock.mockResolvedValue(session)
    await expect(resolve()).resolves.toEqual({ ok: false, error: COPY.forbidden })
    prismaUntouched()
    expect(log.warn).not.toHaveBeenCalled()
    expect(log.error).not.toHaveBeenCalled()
  })
})

describe('resolvePaymentIssue — happy path (SC-3, SC-6, SC-8)', () => {
  it.each([['ADMIN'], ['SUPERADMIN']])('%s resolves an open issue with one conditional update', async (role) => {
    authMock.mockResolvedValue({ user: { id: 'admin-1', role } })
    await expect(resolve()).resolves.toEqual({ ok: true })
    expect(prismaMock.order.updateMany).toHaveBeenCalledTimes(1)
    const { where, data } = prismaMock.order.updateMany.mock.calls[0][0]
    expect(where).toEqual({ id: UUID, paymentIssue: { not: null }, paymentIssueResolvedAt: null })
    expect(data.paymentIssueResolvedAt).toBeInstanceOf(Date)
    expect(data).toMatchObject({ paymentIssueResolvedById: 'admin-1', paymentIssueResolution: COMMENT })
  })

  it('writes one audit warn with ids only', async () => {
    await resolve()
    expect(auditCalls()).toEqual([['admin action: payment issue resolved', { actorId: 'admin-1', orderId: UUID }]])
  })

  it('revalidates the orders list, the order page and the user pages', async () => {
    await resolve()
    expect(revalidatePathMock).toHaveBeenCalledWith('/admin/orders')
    expect(revalidatePathMock).toHaveBeenCalledWith(`/admin/orders/${UUID}`)
    expect(revalidatePathMock).toHaveBeenCalledWith('/admin/users/[id]', 'page')
  })
})

describe('resolvePaymentIssue — validation (SC-4)', () => {
  it.each([
    ['empty comment', { orderId: UUID, comment: '' }],
    ['whitespace comment', { orderId: UUID, comment: '   ' }],
    ['501-character comment', { orderId: UUID, comment: 'я'.repeat(501) }],
    ['bad order id', { orderId: 'order-1', comment: COMMENT }],
  ])('%s → an error, no DB call', async (_l, fields) => {
    const result = await resolve(fields)
    expect(result).toMatchObject({ ok: false, error: expect.any(String) })
    expect((result as { error: string }).error.length).toBeGreaterThan(0)
    prismaUntouched()
  })
})

describe('resolvePaymentIssue — nothing updated (SC-5)', () => {
  beforeEach(() => {
    prismaMock.order.updateMany.mockResolvedValue({ count: 0 })
  })

  it.each([
    ['a missing order', null, COPY.notFound],
    ['an order without an issue', { paymentIssue: null, paymentIssueResolvedAt: null }, COPY.noIssue],
    ['an already resolved order', { paymentIssue: ISSUE, paymentIssueResolvedAt: new Date() }, COPY.alreadyResolved],
  ])('%s → its message, no second write, no audit line', async (_l, row, error) => {
    prismaMock.order.findUnique.mockResolvedValue(row)
    await expect(resolve()).resolves.toEqual({ ok: false, error })
    expect(prismaMock.order.updateMany).toHaveBeenCalledTimes(1)
    expect(auditCalls()).toHaveLength(0)
    expect(revalidatePathMock).not.toHaveBeenCalled()
  })
})

describe('resolvePaymentIssue — unexpected error (SC-7)', () => {
  it('returns the generic message and logs ids and the error name only', async () => {
    prismaMock.order.updateMany.mockRejectedValue(Object.assign(new Error(`db down ${COMMENT}`), { code: 'P1001' }))
    await expect(resolve()).resolves.toEqual({ ok: false, error: COPY.generic })
    expect(log.error).toHaveBeenCalledTimes(1)
    expect(log.error.mock.calls[0][1]).toMatchObject({ actorId: 'admin-1', orderId: UUID })
    expect(auditCalls()).toHaveLength(0)
    expect(revalidatePathMock).not.toHaveBeenCalled()
  })
})

describe('resolvePaymentIssue — privacy (SC-6)', () => {
  it('never logs the comment, the issue text or an address', async () => {
    await resolve({ orderId: UUID, comment: `${COMMENT}, a@b.ru` })
    prismaMock.order.updateMany.mockRejectedValue(new Error(`boom ${COMMENT}`))
    await resolve({ orderId: UUID, comment: `${COMMENT}, a@b.ru` })
    prismaMock.order.updateMany.mockResolvedValue({ count: 0 })
    prismaMock.order.findUnique.mockResolvedValue({ paymentIssue: ISSUE, paymentIssueResolvedAt: new Date() })
    await resolve()
    const logged = JSON.stringify([log.warn.mock.calls, log.error.mock.calls, log.info.mock.calls])
    expect(logged).not.toContain(COMMENT)
    expect(logged).not.toContain(ISSUE)
    expect(logged).not.toContain('@')
  })
})
