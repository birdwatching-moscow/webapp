import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Suspense, type ReactNode } from 'react'
import { render, screen } from '@testing-library/react'
import { findAll, ofType, contains, textOf, withTimeout, type TreeElement } from './helpers/elementTree'

const { authMock, prismaMock } = vi.hoisted(() => ({
  authMock: vi.fn(),
  prismaMock: { user: { findMany: vi.fn(), count: vi.fn() } },
}))

vi.mock('@/lib/auth', () => ({ auth: authMock }))
vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/admin/users',
  useSearchParams: () => new URLSearchParams(),
}))

import UsersPage from '@/app/admin/users/page'
import { UsersSection } from '@/app/admin/users/UsersSection'
import { UsersFilters } from '@/app/admin/users/UsersFilters'
import { AdminTableSkeleton } from '@/components/admin/skeleton/AdminTableSkeleton'
import { listKey } from '@/app/admin/_shared/listUtils'

type RawParams = Record<string, string | string[] | undefined>
type FindManyArgs = { where: unknown; skip: number; take: number }

const PAGE_SIZE = 25
const SHELL_TIMEOUT_MS = 1000
const NEVER = () => new Promise<never>(() => {})

const userRow = (n: number) => ({
  id: `u${n}`, email: `user${n}@test.com`, name: `Пользователь ${n}`, role: 'USER',
  blockedAt: null, createdAt: new Date(Date.UTC(2026, 0, 1 + (n % 28))),
})

const seed = (total: number) => {
  prismaMock.user.count.mockResolvedValue(total)
  prismaMock.user.findMany.mockImplementation(({ skip = 0, take = PAGE_SIZE }: Partial<FindManyArgs>) => {
    const n = Math.max(0, Math.min(take, total - skip))
    return Promise.resolve(Array.from({ length: n }, (_, i) => userRow(skip + i + 1)))
  })
}

const renderSection = async (params: RawParams) => {
  const Section = UsersSection as unknown as (p: { params: RawParams }) => Promise<ReactNode>
  return render(<>{await Section({ params })}</>)
}

const shell = (params: RawParams) =>
  withTimeout(Promise.resolve(UsersPage({ searchParams: Promise.resolve(params) })), SHELL_TIMEOUT_MS, 'users shell')

const sectionBoundary = (tree: ReactNode): TreeElement => {
  const boundaries = findAll(tree, el => el.type === Suspense && contains(el, ofType(UsersSection)))
  expect(boundaries).toHaveLength(1)
  return boundaries[0].el
}

const findManyCalls = () => prismaMock.user.findMany.mock.calls.map(([a]) => a as FindManyArgs)
const pageLinkQuery = (n: number) =>
  new URLSearchParams((screen.getByRole('link', { name: `Страница ${n}` }).getAttribute('href') ?? '').split('?')[1])

beforeEach(() => {
  vi.clearAllMocks()
  authMock.mockResolvedValue({ user: { id: 'me', role: 'SUPERADMIN' } })
})

describe('users — pagination in the section (C12, C13)', () => {
  it('page 2 queries skip 25 / take 25 and counts with the same where', async () => {
    seed(60)
    await renderSection({ page: '2' })
    const args = findManyCalls().at(-1)!
    expect(args.skip).toBe(PAGE_SIZE)
    expect(args.take).toBe(PAGE_SIZE)
    expect(prismaMock.user.count).toHaveBeenCalledWith({ where: args.where })
    expect(screen.getByText(`user${PAGE_SIZE + 1}@test.com`)).toBeInTheDocument()
  })

  it('26 matching users make exactly 2 pages', async () => {
    seed(26)
    await renderSection({})
    expect(screen.getByRole('link', { name: 'Страница 2' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Страница 3' })).toBeNull()
    expect(screen.getAllByText(/@test\.com$/)).toHaveLength(PAGE_SIZE)
  })

  it('page links keep tab and q', async () => {
    seed(60)
    await renderSection({ tab: 'USER', q: 'анна' })
    const qs = pageLinkQuery(2)
    expect(qs.get('tab')).toBe('USER')
    expect(qs.get('q')).toBe('анна')
    expect(qs.get('page')).toBe('2')
  })

  it('page links drop q on a tab without search', async () => {
    seed(60)
    await renderSection({ tab: 'ADMIN', q: 'x' })
    expect(pageLinkQuery(2).has('q')).toBe(false)
  })

  it.each([['abc'], ['-1']])('?page=%j queries with skip 0', async (page) => {
    seed(60)
    await renderSection({ page })
    for (const args of findManyCalls()) expect(args.skip).toBe(0)
  })

  it('?page=999 is clamped to the last page', async () => {
    seed(60)
    await renderSection({ page: '999' })
    expect(findManyCalls().at(-1)!.skip).toBe(2 * PAGE_SIZE)
    expect(screen.getByRole('link', { name: 'Страница 3' })).toHaveAttribute('aria-current', 'page')
  })

  it('never takes more than a page', async () => {
    seed(500)
    await renderSection({})
    for (const args of findManyCalls()) expect(args.take).toBeLessThanOrEqual(PAGE_SIZE)
  })

  it('MAX_ROWS is gone from the users list code', () => {
    for (const file of ['app/admin/users/page.tsx', 'app/admin/users/UsersSection.tsx']) {
      expect(readFileSync(join(process.cwd(), file), 'utf8')).not.toContain('MAX_ROWS')
    }
  })

  it('an empty list shows «Нет пользователей» and no pagination', async () => {
    seed(0)
    await renderSection({})
    expect(screen.getByText('Нет пользователей')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Страница/ })).toBeNull()
  })
})

describe('users — shell renders without waiting for the list (C15, C16)', () => {
  it('resolves while the list queries and auth never resolve, with heading, filters and a keyed Suspense', async () => {
    prismaMock.user.findMany.mockImplementation(NEVER)
    prismaMock.user.count.mockImplementation(NEVER)
    authMock.mockImplementation(NEVER)
    const params = { tab: 'USER', q: 'анна', page: '2' }
    const tree = await shell(params)

    expect(findAll(tree, ofType('h1')).map(h => textOf(h.el))).toContain('Пользователи')
    expect(findAll(tree, ofType(UsersFilters))).toHaveLength(1)

    const boundary = sectionBoundary(tree)
    expect(boundary.key).toBe(listKey(params))
    expect((boundary.props.fallback as TreeElement).type).toBe(AdminTableSkeleton)
    expect(prismaMock.user.findMany).not.toHaveBeenCalled()
  })

  it('the Suspense key changes with the tab and the page', async () => {
    const a = sectionBoundary(await shell({ tab: 'USER' }))
    const b = sectionBoundary(await shell({ tab: 'ADMIN' }))
    const c = sectionBoundary(await shell({ tab: 'USER', page: '2' }))
    expect(new Set([a.key, b.key, c.key]).size).toBe(3)
  })
})
