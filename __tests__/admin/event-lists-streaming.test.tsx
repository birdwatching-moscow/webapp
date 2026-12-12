import { describe, it, expect, vi, beforeEach } from 'vitest'
import { Suspense, type ComponentType, type ReactNode } from 'react'
import { render, screen } from '@testing-library/react'
import { findAll, ofType, contains, textOf, withTimeout, type TreeElement } from './helpers/elementTree'

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    walk:       { findMany: vi.fn(), count: vi.fn() },
    expedition: { findMany: vi.fn(), count: vi.fn() },
    teamMember: { findMany: vi.fn() },
  },
}))

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/admin',
  useSearchParams: () => new URLSearchParams(),
}))

import WalksPage from '@/app/admin/walks/page'
import ExpeditionsPage from '@/app/admin/expeditions/page'
import { WalksSection } from '@/app/admin/walks/WalksSection'
import { ExpeditionsSection } from '@/app/admin/expeditions/ExpeditionsSection'
import { WalksTabBadge } from '@/app/admin/walks/WalksTabBadge'
import { ExpeditionsTabBadge } from '@/app/admin/expeditions/ExpeditionsTabBadge'
import { WalksFilters } from '@/app/admin/walks/WalksFilters'
import { AdminTableSkeleton } from '@/components/admin/skeleton/AdminTableSkeleton'
import { listKey } from '@/app/admin/_shared/listUtils'

type RawParams = Record<string, string | string[] | undefined>
type ModelMock = { findMany: ReturnType<typeof vi.fn>; count: ReturnType<typeof vi.fn> }

const PAGE_SIZE = 20
const SHELL_TIMEOUT_MS = 1000
const NEVER = () => new Promise<never>(() => {})
const GUIDES = [{ id: 'g1', name: 'Анна' }, { id: 'g2', name: 'Борис' }]

const walkRow = (n: number) => ({
  id: `walk-${n}`, title: `Прогулка ${n}`,
  startsAt: new Date(Date.UTC(2027, 0, 1 + (n % 28), 6)), endsAt: null,
  status: 'ACTIVE', capacity: 10, createdBy: null,
  updatedAt: new Date('2026-12-01T00:00:00Z'), updatedBy: null,
  _count: { tickets: 2 }, guide: { name: 'Анна' },
})

const expeditionRow = (n: number) => ({
  id: `exp-${n}`, title: `Экспедиция ${n}`,
  startsAt: new Date(Date.UTC(2027, 0, 1 + (n % 28), 6)), endsAt: null,
  totalSpots: 10, spotsLeft: 4, status: 'ACTIVE', createdBy: null,
  updatedAt: new Date('2026-12-01T00:00:00Z'), updatedBy: null,
  guides: [{ name: 'Анна' }],
})

type Case = {
  name: string
  heading: string
  emptyActive: string
  model: () => ModelMock
  row: (n: number) => object
  rowTitle: (n: number) => string
  Page: (props: { searchParams: Promise<RawParams> }) => Promise<ReactNode>
  Section: ComponentType<{ params: RawParams }>
  Badge: ComponentType<{ tab: 'active' | 'draft' }>
}

const CASES: Case[] = [
  {
    name: 'walks', heading: 'Прогулки', emptyActive: 'Нет предстоящих прогулок',
    model: () => prismaMock.walk, row: walkRow, rowTitle: n => `Прогулка ${n}`,
    Page: WalksPage as Case['Page'], Section: WalksSection as unknown as Case['Section'],
    Badge: WalksTabBadge as unknown as Case['Badge'],
  },
  {
    name: 'expeditions', heading: 'Экспедиции', emptyActive: 'Нет предстоящих экспедиций',
    model: () => prismaMock.expedition, row: expeditionRow, rowTitle: n => `Экспедиция ${n}`,
    Page: ExpeditionsPage as Case['Page'], Section: ExpeditionsSection as unknown as Case['Section'],
    Badge: ExpeditionsTabBadge as unknown as Case['Badge'],
  },
]

/** findMany returns rows numbered from skip+1, honouring take, out of `total` rows. */
const seed = (c: Case, total: number) => {
  c.model().count.mockResolvedValue(total)
  c.model().findMany.mockImplementation(({ skip = 0, take = PAGE_SIZE }: { skip?: number; take?: number }) => {
    const n = Math.max(0, Math.min(take, total - skip))
    return Promise.resolve(Array.from({ length: n }, (_, i) => c.row(skip + i + 1)))
  })
}

// Async Server Components can't be rendered by RTL directly: resolve the section, then render its output.
const renderSection = async (c: Case, params: RawParams) => {
  const Section = c.Section as unknown as (p: { params: RawParams }) => Promise<ReactNode>
  return render(<>{await Section({ params })}</>)
}

const renderBadge = async (c: Case, tab: 'active' | 'draft') => {
  const Badge = c.Badge as unknown as (p: { tab: 'active' | 'draft' }) => Promise<ReactNode>
  return render(<>{await Badge({ tab })}</>)
}

const shell = (c: Case, params: RawParams) =>
  withTimeout(Promise.resolve(c.Page({ searchParams: Promise.resolve(params) })), SHELL_TIMEOUT_MS, `${c.name} shell`)

const sectionBoundary = (c: Case, tree: ReactNode): TreeElement => {
  const boundaries = findAll(tree, el => el.type === Suspense && contains(el, ofType(c.Section)))
  expect(boundaries).toHaveLength(1)
  return boundaries[0].el
}

const lastFindManyArgs = (c: Case) => c.model().findMany.mock.calls.at(-1)?.[0] as { skip: number; take: number }

beforeEach(() => {
  vi.clearAllMocks()
  prismaMock.teamMember.findMany.mockResolvedValue(GUIDES)
})

describe.each(CASES)('$name — page parsing in the section (C9, C10)', (c) => {
  it.each([['abc'], ['-1'], ['0'], ['2abc']])('?page=%j queries with skip 0 and does not throw', async (page) => {
    seed(c, 45)
    await renderSection(c, { page })
    expect(c.model().findMany).toHaveBeenCalled()
    for (const [args] of c.model().findMany.mock.calls) expect(args.skip).toBe(0)
    expect(screen.getByText(c.rowTitle(1))).toBeInTheDocument()
  })

  it('?page=999 with 3 pages shows page 3, clamped', async () => {
    seed(c, 2 * PAGE_SIZE + 5)
    await renderSection(c, { page: '999' })
    const args = lastFindManyArgs(c)
    expect(args.skip).toBe(2 * PAGE_SIZE)
    expect(args.take).toBe(PAGE_SIZE)
    expect(screen.getByText(c.rowTitle(2 * PAGE_SIZE + 1))).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Страница 3' })).toHaveAttribute('aria-current', 'page')
  })

  it('a valid page queries the right slice', async () => {
    seed(c, 2 * PAGE_SIZE + 5)
    await renderSection(c, { page: '2' })
    expect(lastFindManyArgs(c).skip).toBe(PAGE_SIZE)
    expect(screen.getByText(c.rowTitle(PAGE_SIZE + 1))).toBeInTheDocument()
  })

  it('an empty list shows the empty label and no pagination', async () => {
    seed(c, 0)
    await renderSection(c, { page: '3' })
    expect(screen.getByText(c.emptyActive)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Страница/ })).toBeNull()
  })
})

describe.each(CASES)('$name — tab badge counts stream separately (C17)', (c) => {
  it.each([['active'], ['draft'], ['all']])('the %s-tab section counts only its own total', async (tab) => {
    seed(c, 3)
    await renderSection(c, { tab })
    expect(c.model().count).toHaveBeenCalledTimes(1)
  })

  it('the badge shows the count when it is above zero', async () => {
    c.model().count.mockResolvedValue(3)
    await renderBadge(c, 'draft')
    expect(screen.getByText('3')).toBeInTheDocument()
    expect(c.model().count.mock.calls[0][0].where.status).toBe('DRAFT')
  })

  it('the badge renders nothing for zero', async () => {
    c.model().count.mockResolvedValue(0)
    const { container } = await renderBadge(c, 'active')
    expect(container).toBeEmptyDOMElement()
  })

  it('each badge sits in its own Suspense boundary, outside the table boundary', async () => {
    const tree = await shell(c, {})
    const badges = findAll(tree, ofType(c.Badge))
    expect(badges.length).toBeGreaterThan(0)
    for (const { ancestors } of badges) expect(ancestors.some(a => a.type === Suspense)).toBe(true)
    expect(contains(sectionBoundary(c, tree), ofType(c.Badge))).toBe(false)
  })
})

describe.each(CASES)('$name — shell renders without waiting for the list (C15, C16)', (c) => {
  it('resolves while the list queries never resolve, with heading, filters and a keyed Suspense', async () => {
    c.model().findMany.mockImplementation(NEVER)
    c.model().count.mockImplementation(NEVER)
    const params = { tab: 'all', q: 'утка', page: '2' }
    const tree = await shell(c, params)

    const headings = findAll(tree, ofType('h1'))
    expect(headings.map(h => textOf(h.el))).toContain(c.heading)
    expect(findAll(tree, ofType(WalksFilters))).toHaveLength(1)

    const boundary = sectionBoundary(c, tree)
    expect(boundary.key).toBe(listKey(params))
    expect((boundary.props.fallback as TreeElement).type).toBe(AdminTableSkeleton)
    expect(c.model().findMany).not.toHaveBeenCalled()
  })

  it('the Suspense key changes with the page', async () => {
    const a = sectionBoundary(c, await shell(c, { page: '1' }))
    const b = sectionBoundary(c, await shell(c, { page: '2' }))
    expect(a.key).not.toBe(b.key)
  })
})

describe.each(CASES)('$name — guides are loaded only for the «all» tab (C23)', (c) => {
  it.each([[{}], [{ tab: 'active' }], [{ tab: 'draft' }]])('%j does not query team members', async (params) => {
    await shell(c, params)
    expect(prismaMock.teamMember.findMany).not.toHaveBeenCalled()
  })

  it('the all tab queries them once and passes them to the filters', async () => {
    const tree = await shell(c, { tab: 'all' })
    expect(prismaMock.teamMember.findMany).toHaveBeenCalledTimes(1)
    const [filters] = findAll(tree, ofType(WalksFilters))
    expect(filters.el.props.guides).toEqual(GUIDES)
  })
})
