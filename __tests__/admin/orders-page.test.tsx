import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'

const { prismaMock, redirectMock } = vi.hoisted(() => ({
  prismaMock: { order: { findUnique: vi.fn(), findMany: vi.fn() } },
  redirectMock: vi.fn((url: string) => { throw new Error(`NEXT_REDIRECT ${url}`) }),
}))

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))
vi.mock('next/navigation', () => ({ redirect: redirectMock, notFound: vi.fn() }))
vi.mock('@/hooks/useBrowserTimeZone', () => ({ useBrowserTimeZone: () => 'Europe/Moscow' }))

import AdminOrdersPage from '@/app/admin/orders/page'
import { resolveServerTree } from './helpers/resolveServerTree'

const UUID = '3f2b8c1e-aaaa-4bbb-8ccc-1234567890ab'
const NOT_FOUND = 'Заказ не найден'
const INVALID = /Не похоже на номер заказа/

const listRow = (n: number) => ({
  id: `00000000-0000-4000-8000-00000000${String(n).padStart(4, '0')}`,
  createdAt: new Date(Date.UTC(2026, 11, 1, 10, n)),
  status: 'PAID',
  expiresAt: new Date('2026-12-01T10:15:00Z'),
  totalKopecks: 150000,
  user: { email: `buyer${n}@test.com` },
})

const renderPage = async (q?: string) =>
  render(await resolveServerTree(AdminOrdersPage({ searchParams: Promise.resolve(q === undefined ? {} : { q }) })))

const prismaUntouched = () => {
  expect(prismaMock.order.findUnique).not.toHaveBeenCalled()
  expect(prismaMock.order.findMany).not.toHaveBeenCalled()
}

beforeEach(() => {
  vi.clearAllMocks()
  prismaMock.order.findUnique.mockResolvedValue(null)
  prismaMock.order.findMany.mockResolvedValue([])
})

describe('/admin/orders — form (SC-2)', () => {
  // Changed with human OK (resolve-payment-issues O-1): the empty page now loads the open-issue list.
  it('shows a labelled search box and «Найти»; only the open-issue list is queried', async () => {
    await renderPage()
    expect(screen.getByRole('heading', { level: 1, name: 'Покупки' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: /Номер заказа/ })).toHaveAttribute('name', 'q')
    expect(screen.getByRole('button', { name: 'Найти' })).toBeInTheDocument()
    expect(prismaMock.order.findUnique).not.toHaveBeenCalled()
    expect(prismaMock.order.findMany).toHaveBeenCalledTimes(1)
    expect(prismaMock.order.findMany.mock.calls[0][0].where).toEqual({ paymentIssue: { not: null }, paymentIssueResolvedAt: null })
  })
})

describe('/admin/orders — invalid input (SC-3)', () => {
  it.each([['BW-12'], ['hello']])('%j shows a hint and does not query', async (q) => {
    await renderPage(q)
    expect(screen.getByText(INVALID)).toBeInTheDocument()
    prismaUntouched()
  })
})

describe('/admin/orders — order id (SC-4)', () => {
  it('redirects to the order page when the id exists', async () => {
    prismaMock.order.findUnique.mockResolvedValue({ id: UUID })
    await expect(renderPage(UUID.toUpperCase())).rejects.toThrow('NEXT_REDIRECT')
    expect(prismaMock.order.findUnique).toHaveBeenCalledWith({ where: { id: UUID }, select: { id: true } })
    expect(redirectMock).toHaveBeenCalledWith(`/admin/orders/${UUID}`)
  })

  it('shows «Заказ не найден» for an unknown id', async () => {
    await renderPage(UUID)
    expect(screen.getByText(NOT_FOUND)).toBeInTheDocument()
    expect(redirectMock).not.toHaveBeenCalled()
  })
})

describe('/admin/orders — BW reference (SC-5, SC-6)', () => {
  it('lists matches newest first with status, total, buyer email and a link — even for one match', async () => {
    prismaMock.order.findMany.mockResolvedValue([listRow(1)])
    await renderPage('bw-1a2b')

    const args = prismaMock.order.findMany.mock.calls[0][0]
    expect(args.where).toEqual({ id: { endsWith: '1a2b' } })
    expect(args.orderBy).toEqual({ createdAt: 'desc' })
    expect(args.take).toBe(21)

    const rows = screen.getAllByRole('row').slice(1)
    expect(rows).toHaveLength(1)
    expect(within(rows[0]).getByRole('link')).toHaveAttribute('href', `/admin/orders/${listRow(1).id}`)
    expect(within(rows[0]).getByText('Оплачен')).toBeInTheDocument()
    expect(within(rows[0]).getByText(/1\s500 ₽/)).toBeInTheDocument()
    expect(within(rows[0]).getByText('buyer1@test.com')).toBeInTheDocument()
    expect(redirectMock).not.toHaveBeenCalled()
  })

  it('shows 20 rows and a note when there are more matches', async () => {
    prismaMock.order.findMany.mockResolvedValue(Array.from({ length: 21 }, (_, i) => listRow(i)))
    await renderPage('BW-1A2B')
    expect(screen.getAllByRole('row').slice(1)).toHaveLength(20)
    expect(screen.getByText(/Показаны последние 20/)).toBeInTheDocument()
  })

  it('shows «Заказ не найден» when nothing matches', async () => {
    await renderPage('BW-1A2B')
    expect(screen.getByText(NOT_FOUND)).toBeInTheDocument()
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('selects only the listed fields', async () => {
    prismaMock.order.findMany.mockResolvedValue([listRow(1)])
    await renderPage('BW-1A2B')
    const { select } = prismaMock.order.findMany.mock.calls[0][0]
    expect(Object.keys(select).sort()).toEqual(['createdAt', 'expiresAt', 'id', 'status', 'totalKopecks', 'user'])
    expect(select.user).toEqual({ select: { email: true } })
  })
})

describe('/admin/orders — «Требуют проверки» list (resolve-payment-issues SC-9 to SC-11)', () => {
  const issueRow = (n: number) => ({
    ...listRow(n),
    paymentIssue: `Oversold: walk walk-${n} has 11 paid tickets for capacity 10`,
    orderItems: [{ walk: { id: `walk-${n}`, title: `Прогулка ${n}` } }],
  })

  it('lists open issues newest first, with a link, status, total, email and the issue text', async () => {
    prismaMock.order.findMany.mockResolvedValue([issueRow(1)])
    await renderPage()

    const args = prismaMock.order.findMany.mock.calls[0][0]
    expect(args.where).toEqual({ paymentIssue: { not: null }, paymentIssueResolvedAt: null })
    expect(args.orderBy).toEqual({ createdAt: 'desc' })
    expect(args.take).toBe(51)
    // orderItems added with human OK (walk-all-tickets): walk names for the Russian issue text
    expect(Object.keys(args.select).sort()).toEqual(['createdAt', 'expiresAt', 'id', 'orderItems', 'paymentIssue', 'status', 'totalKopecks', 'user'])
    expect(args.select.user).toEqual({ select: { email: true } })
    expect(args.select.orderItems).toEqual({ select: { walk: { select: { id: true, title: true } } } })

    expect(screen.getByRole('heading', { level: 2, name: 'Требуют проверки' })).toBeInTheDocument()
    const rows = screen.getAllByRole('row').slice(1)
    expect(rows).toHaveLength(1)
    expect(within(rows[0]).getByRole('link')).toHaveAttribute('href', `/admin/orders/${listRow(1).id}`)
    expect(within(rows[0]).getByText('Оплачен')).toBeInTheDocument()
    expect(within(rows[0]).getByText(/1\s500 ₽/)).toBeInTheDocument()
    expect(within(rows[0]).getByText('buyer1@test.com')).toBeInTheDocument()
    expect(within(rows[0]).getByText(
      'Мест продано больше, чем есть: на прогулке «Прогулка 1» оплаченных билетов — 11, а мест — 10.',
    )).toBeInTheDocument()
    expect(rows[0]).not.toHaveTextContent('Oversold')
    expect(prismaMock.order.findUnique).not.toHaveBeenCalled()
  })

  it('says there is nothing to review when the list is empty', async () => {
    await renderPage()
    expect(screen.getByText('Заказов, требующих проверки, нет')).toBeInTheDocument()
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('shows 50 rows and a note when there are more', async () => {
    prismaMock.order.findMany.mockResolvedValue(Array.from({ length: 51 }, (_, i) => issueRow(i)))
    await renderPage()
    expect(screen.getAllByRole('row').slice(1)).toHaveLength(50)
    expect(screen.getByText(/Показаны первые 50/)).toBeInTheDocument()
  })

  it.each([[UUID], ['BW-1A2B'], ['hello']])('is not queried or shown when searching for %j', async (q) => {
    await renderPage(q)
    const openListCalls = prismaMock.order.findMany.mock.calls.filter(([a]) => a?.where?.paymentIssueResolvedAt === null)
    expect(openListCalls).toHaveLength(0)
    expect(screen.queryByRole('heading', { level: 2, name: 'Требуют проверки' })).toBeNull()
  })
})

describe('/admin/orders — what the page lists (orders page hint)', () => {
  const HINT = /Здесь — поиск заказа и заказы с проблемой оплаты/

  it('explains that all purchases of an event are on the event page, «Покупки» tab', async () => {
    await renderPage()
    const hint = screen.getByText(HINT)
    expect(hint).toHaveTextContent('Все покупки события — на его странице, во вкладке «Покупки».')
  })

  it('shows the hint while searching too', async () => {
    await renderPage('BW-12')
    expect(screen.getByText(HINT)).toBeInTheDocument()
  })
})
