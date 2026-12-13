import { describe, it, expect, vi, beforeEach } from 'vitest'
import { Suspense, type ReactNode } from 'react'
import { findAll, ofType, contains, textOf, withTimeout, type TreeElement } from './helpers/elementTree'

const { prismaMock, redirectMock } = vi.hoisted(() => ({
  prismaMock: { order: { findUnique: vi.fn(), findMany: vi.fn() } },
  redirectMock: vi.fn((url: string) => { throw new Error(`NEXT_REDIRECT ${url}`) }),
}))

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))
vi.mock('next/navigation', () => ({ redirect: redirectMock, notFound: vi.fn() }))
vi.mock('@/hooks/useBrowserTimeZone', () => ({ useBrowserTimeZone: () => 'Europe/Moscow' }))

import AdminOrdersPage from '@/app/admin/orders/page'
import { OpenIssuesSection } from '@/app/admin/orders/OpenIssuesSection'
import { OrderRefSection } from '@/app/admin/orders/OrderRefSection'
import { AdminTableSkeleton } from '@/components/admin/skeleton/AdminTableSkeleton'

const SHELL_TIMEOUT_MS = 1000
const NEVER = () => new Promise<never>(() => {})
const UUID = '3f2b8c1e-aaaa-4bbb-8ccc-1234567890ab'

const shell = (q?: string) =>
  withTimeout(
    Promise.resolve(AdminOrdersPage({ searchParams: Promise.resolve(q === undefined ? {} : { q }) })),
    SHELL_TIMEOUT_MS,
    'orders shell',
  )

const boundariesWith = (tree: ReactNode, type: unknown): TreeElement[] =>
  findAll(tree, el => el.type === Suspense && contains(el, ofType(type))).map(f => f.el)

const expectSearchForm = (tree: ReactNode) => {
  expect(findAll(tree, ofType('h1')).map(h => textOf(h.el))).toContain('Покупки')
  expect(findAll(tree, el => el.type === 'input' && el.props.name === 'q')).toHaveLength(1)
}

beforeEach(() => {
  vi.clearAllMocks()
  prismaMock.order.findUnique.mockResolvedValue(null)
  prismaMock.order.findMany.mockImplementation(NEVER)
})

describe('orders — shell renders the search form without waiting for lists (C15)', () => {
  it('plain page: the open-issues list streams in its own Suspense', async () => {
    const tree = await shell()
    expectSearchForm(tree)
    const [boundary] = boundariesWith(tree, OpenIssuesSection)
    expect(boundary).toBeDefined()
    expect((boundary.props.fallback as TreeElement).type).toBe(AdminTableSkeleton)
    expect(boundariesWith(tree, OrderRefSection)).toHaveLength(0)
    expect(prismaMock.order.findMany).not.toHaveBeenCalled()
  })

  it('BW code: the matches stream in their own Suspense and the open-issues list is absent', async () => {
    const tree = await shell('BW-1A2B')
    expectSearchForm(tree)
    const [boundary] = boundariesWith(tree, OrderRefSection)
    expect(boundary).toBeDefined()
    expect((boundary.props.fallback as TreeElement).type).toBe(AdminTableSkeleton)
    expect(boundary.props.children).toMatchObject({ props: { suffix: '1a2b' } })
    expect(boundariesWith(tree, OpenIssuesSection)).toHaveLength(0)
    expect(prismaMock.order.findMany).not.toHaveBeenCalled()
  })

  it('the BW matches boundary is keyed by the query, so a new search shows the skeleton again', async () => {
    const [a] = boundariesWith(await shell('BW-1A2B'), OrderRefSection)
    const [b] = boundariesWith(await shell('BW-3C4D'), OrderRefSection)
    expect(a.key).not.toBe(b.key)
  })

  it('full order id: the lookup stays in the shell (redirect must happen before streaming)', async () => {
    prismaMock.order.findUnique.mockResolvedValue({ id: UUID })
    await expect(shell(UUID)).rejects.toThrow('NEXT_REDIRECT')
    expect(redirectMock).toHaveBeenCalledWith(`/admin/orders/${UUID}`)
  })
})
