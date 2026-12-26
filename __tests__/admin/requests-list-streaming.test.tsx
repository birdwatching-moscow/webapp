import { describe, it, expect, vi, beforeEach } from 'vitest'
import { Suspense, type ReactNode } from 'react'
import { render, screen } from '@testing-library/react'
import { findAll, ofType, contains, textOf, withTimeout, type TreeElement } from './helpers/elementTree'

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: { request: { findMany: vi.fn(), count: vi.fn() } },
}))

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))
vi.mock('@/app/admin/requests/_actions', () => ({ deleteRequest: vi.fn(), updateRequestStatus: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/admin/requests',
  useSearchParams: () => new URLSearchParams(),
}))

import RequestsPage from '@/app/admin/requests/page'
import { RequestsSection } from '@/app/admin/requests/RequestsSection'
import { RequestsFilters } from '@/app/admin/requests/RequestsFilters'
import { AdminTableSkeleton } from '@/components/admin/skeleton/AdminTableSkeleton'
import { listKey } from '@/app/admin/_shared/listUtils'

type RawParams = Record<string, string | string[] | undefined>

const PAGE_SIZE = 25
const SHELL_TIMEOUT_MS = 1000
const NEVER = () => new Promise<never>(() => {})

const requestRow = (n: number) => ({
  id: `req-${n}`, type: 'CERTIFICATE', expeditionId: null, expedition: null,
  name: `Заявитель ${n}`, email: `person${n}@test.com`, message: 'Вопрос',
  status: 'NEW', createdAt: new Date(Date.UTC(2026, 11, 1, 10, n % 60)),
})

const seed = (total: number) => {
  prismaMock.request.count.mockResolvedValue(total)
  prismaMock.request.findMany.mockImplementation(({ skip = 0, take = PAGE_SIZE }: { skip?: number; take?: number }) => {
    const n = Math.max(0, Math.min(take, total - skip))
    return Promise.resolve(Array.from({ length: n }, (_, i) => requestRow(skip + i + 1)))
  })
}

const renderSection = async (params: RawParams) => {
  const Section = RequestsSection as unknown as (p: { params: RawParams }) => Promise<ReactNode>
  return render(<>{await Section({ params })}</>)
}

const shell = (params: RawParams) =>
  withTimeout(Promise.resolve(RequestsPage({ searchParams: Promise.resolve(params) })), SHELL_TIMEOUT_MS, 'requests shell')

const sectionBoundary = (tree: ReactNode): TreeElement => {
  const boundaries = findAll(tree, el => el.type === Suspense && contains(el, ofType(RequestsSection)))
  expect(boundaries).toHaveLength(1)
  return boundaries[0].el
}

const lastFindManyArgs = () =>
  prismaMock.request.findMany.mock.calls.at(-1)?.[0] as { skip: number; take: number }

beforeEach(() => {
  vi.clearAllMocks()
})

describe('requests — page parsing in the section (C9, C10)', () => {
  it.each([['abc'], ['-1'], ['0'], ['2abc']])('?page=%j queries with skip 0 and does not throw', async (page) => {
    seed(60)
    await renderSection({ page })
    expect(prismaMock.request.findMany).toHaveBeenCalled()
    for (const [args] of prismaMock.request.findMany.mock.calls) expect(args.skip).toBe(0)
    expect(screen.getByText('Заявитель 1')).toBeInTheDocument()
  })

  it('?page=999 with 3 pages shows page 3, clamped', async () => {
    seed(2 * PAGE_SIZE + 5)
    await renderSection({ page: '999' })
    const args = lastFindManyArgs()
    expect(args.skip).toBe(2 * PAGE_SIZE)
    expect(args.take).toBe(PAGE_SIZE)
    expect(screen.getByText(`Заявитель ${2 * PAGE_SIZE + 1}`)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Страница 3' })).toHaveAttribute('aria-current', 'page')
  })

  it('page links keep the filters', async () => {
    seed(2 * PAGE_SIZE + 5)
    await renderSection({ q: 'утка', status: ['NEW', 'OPEN'], page: '1' })
    const href = screen.getByRole('link', { name: 'Страница 2' }).getAttribute('href') ?? ''
    const qs = new URLSearchParams(href.split('?')[1])
    expect(qs.get('q')).toBe('утка')
    expect(qs.getAll('status')).toEqual(['NEW', 'OPEN'])
    expect(qs.get('page')).toBe('2')
  })

  it('an empty list shows «Нет заявок» and no pagination', async () => {
    seed(0)
    await renderSection({})
    expect(screen.getByText('Нет заявок')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Страница/ })).toBeNull()
  })
})

describe('requests — shell renders without waiting for the list (C15, C16)', () => {
  it('resolves while the list queries never resolve, with heading, filters and a keyed Suspense', async () => {
    prismaMock.request.findMany.mockImplementation(NEVER)
    prismaMock.request.count.mockImplementation(NEVER)
    const params = { q: 'утка', status: 'NEW', page: '2' }
    const tree = await shell(params)

    expect(findAll(tree, ofType('h1')).map(h => textOf(h.el))).toContain('Заявки')
    expect(findAll(tree, ofType(RequestsFilters))).toHaveLength(1)

    const boundary = sectionBoundary(tree)
    expect(boundary.key).toBe(listKey(params))
    expect((boundary.props.fallback as TreeElement).type).toBe(AdminTableSkeleton)
    expect(prismaMock.request.findMany).not.toHaveBeenCalled()
    expect(prismaMock.request.count).not.toHaveBeenCalled()
  })

  it('the Suspense key changes with the filters', async () => {
    const a = sectionBoundary(await shell({ status: 'NEW' }))
    const b = sectionBoundary(await shell({ status: 'CLOSED' }))
    expect(a.key).not.toBe(b.key)
  })
})
