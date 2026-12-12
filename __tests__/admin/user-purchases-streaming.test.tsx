import { describe, it, expect, vi, beforeEach } from 'vitest'
import { Suspense, type ReactNode } from 'react'
import { render, screen } from '@testing-library/react'
import { findAll, ofType, contains, textOf, withTimeout, type TreeElement } from './helpers/elementTree'

const { prismaMock, notFoundMock } = vi.hoisted(() => ({
  prismaMock: { user: { findFirst: vi.fn() }, order: { findMany: vi.fn(), count: vi.fn() } },
  notFoundMock: vi.fn(() => { throw new Error('NEXT_NOT_FOUND') }),
}))

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))
vi.mock('next/navigation', () => ({ notFound: notFoundMock }))
vi.mock('@/hooks/useBrowserTimeZone', () => ({ useBrowserTimeZone: () => 'Europe/Moscow' }))

import UserPurchasesPage from '@/app/admin/users/[id]/page'
import { UserPurchasesSection } from '@/app/admin/users/[id]/UserPurchasesSection'
import { AdminTableSkeleton } from '@/components/admin/skeleton/AdminTableSkeleton'
import { listKey } from '@/app/admin/_shared/listUtils'

type RawParams = Record<string, string | string[] | undefined>
type FindManyArgs = { where: unknown; orderBy: unknown; skip: number; take: number }

const PAGE_SIZE = 20
const SHELL_TIMEOUT_MS = 1000
const NEVER = () => new Promise<never>(() => {})
const USER_ID = 'user-1'

const USER = {
  id: USER_ID, email: 'anna@test.com', name: 'Анна', role: 'USER',
  blockedAt: null, createdAt: new Date('2026-01-15T09:05:00Z'),
}
const WALK = { id: 'walk-1', title: 'Лесная прогулка', startsAt: new Date('2026-12-20T07:00:00Z') }

const orderRow = (n: number) => ({
  id: `order-${n}`, createdAt: new Date(Date.UTC(2026, 10, 1, 10, n % 60)), status: 'PAID',
  expiresAt: new Date('2026-11-01T10:15:00Z'), totalKopecks: 150000,
  paymentIssue: null, paymentIssueResolvedAt: null, paymentIssueResolution: null,
  orderItems: [{ quantity: 1, unitPriceKopecks: 150000, hasBinoculars: false, ticketTypeName: 'Взрослый', walk: WALK }],
})

const seed = (total: number) => {
  prismaMock.order.count.mockResolvedValue(total)
  prismaMock.order.findMany.mockImplementation(({ skip = 0, take = PAGE_SIZE }: Partial<FindManyArgs>) => {
    const n = Math.max(0, Math.min(take, total - skip))
    return Promise.resolve(Array.from({ length: n }, (_, i) => orderRow(skip + i + 1)))
  })
}

const renderSection = async (params: RawParams) => {
  const Section = UserPurchasesSection as unknown as (p: { userId: string; params: RawParams }) => Promise<ReactNode>
  return render(<>{await Section({ userId: USER_ID, params })}</>)
}

const shell = (searchParams: RawParams) =>
  withTimeout(
    Promise.resolve(UserPurchasesPage({ params: Promise.resolve({ id: USER_ID }), searchParams: Promise.resolve(searchParams) })),
    SHELL_TIMEOUT_MS,
    'purchases shell',
  )

const sectionBoundary = (tree: ReactNode): TreeElement => {
  const boundaries = findAll(tree, el => el.type === Suspense && contains(el, ofType(UserPurchasesSection)))
  expect(boundaries).toHaveLength(1)
  return boundaries[0].el
}

const orderLinks = () =>
  screen.getAllByRole('link')
    .map(a => a.getAttribute('href') ?? '')
    .filter(h => h.startsWith('/admin/orders/'))

const findManyCalls = () => prismaMock.order.findMany.mock.calls.map(([a]) => a as FindManyArgs)

beforeEach(() => {
  vi.clearAllMocks()
  prismaMock.user.findFirst.mockResolvedValue(USER)
})

describe('purchase history — pagination (C14)', () => {
  it('queries this user’s orders, newest first, 20 per page, and counts them', async () => {
    seed(45)
    await renderSection({})
    const args = findManyCalls().at(-1)!
    expect(args.where).toEqual({ userId: USER_ID })
    expect(args.orderBy).toEqual({ createdAt: 'desc' })
    expect(args.skip).toBe(0)
    expect(args.take).toBe(PAGE_SIZE)
    expect(prismaMock.order.count).toHaveBeenCalledWith({ where: { userId: USER_ID } })
  })

  it('page 2 of 45 shows orders 21–40', async () => {
    seed(45)
    await renderSection({ page: '2' })
    expect(findManyCalls().at(-1)!.skip).toBe(PAGE_SIZE)
    const links = orderLinks()
    expect(links).toContain('/admin/orders/order-21')
    expect(links).toContain('/admin/orders/order-40')
    expect(links).not.toContain('/admin/orders/order-20')
    expect(links).not.toContain('/admin/orders/order-41')
  })

  it.each([['abc'], ['0']])('?page=%j shows page 1', async (page) => {
    seed(45)
    await renderSection({ page })
    for (const args of findManyCalls()) expect(args.skip).toBe(0)
  })

  it('page links point to this user’s page', async () => {
    seed(45)
    await renderSection({})
    expect(screen.getByRole('link', { name: 'Страница 2' })).toHaveAttribute('href', `/admin/users/${USER_ID}?page=2`)
  })

  it('no orders: «Покупок нет» and no pagination', async () => {
    seed(0)
    await renderSection({})
    expect(screen.getByText('Покупок нет')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Страница/ })).toBeNull()
  })
})

describe('purchase history — shell renders the user card without waiting for orders (C15, C16)', () => {
  it('resolves while the order queries never resolve, with heading, user card and a keyed Suspense', async () => {
    prismaMock.order.findMany.mockImplementation(NEVER)
    prismaMock.order.count.mockImplementation(NEVER)
    const searchParams = { page: '2' }
    const tree = await shell(searchParams)

    expect(findAll(tree, ofType('h1')).map(h => textOf(h.el))).toContain('Пользователь')
    expect(findAll(tree, ofType('dd')).map(d => textOf(d.el))).toContain(USER.email)

    const boundary = sectionBoundary(tree)
    expect(boundary.key).toBe(listKey(searchParams))
    expect((boundary.props.fallback as TreeElement).type).toBe(AdminTableSkeleton)
    expect(boundary.props.children).toMatchObject({ props: { userId: USER_ID } })
    expect(prismaMock.order.findMany).not.toHaveBeenCalled()
  })

  it('an unknown user is a 404 before anything streams', async () => {
    prismaMock.user.findFirst.mockResolvedValue(null)
    await expect(shell({})).rejects.toThrow('NEXT_NOT_FOUND')
    expect(prismaMock.order.findMany).not.toHaveBeenCalled()
  })

  it('the Suspense key changes with the page', async () => {
    const a = sectionBoundary(await shell({}))
    const b = sectionBoundary(await shell({ page: '2' }))
    expect(a.key).not.toBe(b.key)
  })
})
