import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'

const { prismaMock, notFoundMock } = vi.hoisted(() => ({
  prismaMock: { user: { findFirst: vi.fn() }, order: { findMany: vi.fn(), count: vi.fn() } },
  notFoundMock: vi.fn(() => { throw new Error('NEXT_NOT_FOUND') }),
}))

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))
vi.mock('next/navigation', () => ({ notFound: notFoundMock }))
vi.mock('@/hooks/useBrowserTimeZone', () => ({ useBrowserTimeZone: () => 'Europe/Moscow' }))

import UserPurchasesPage from '@/app/admin/users/[id]/page'
import { resolveServerTree } from './helpers/resolveServerTree'

const USER = {
  id: 'user-1', email: 'anna@test.com', name: 'Анна', role: 'USER',
  blockedAt: null, createdAt: new Date('2026-01-15T09:05:00Z'),
}

const WALK = { id: 'walk-1', title: 'Лесная прогулка', startsAt: new Date('2026-12-20T07:00:00Z') }

const ORDERS = [
  {
    id: 'order-new', createdAt: new Date('2026-12-08T10:00:00Z'), status: 'PAID',
    expiresAt: new Date('2026-12-08T10:15:00Z'), totalKopecks: 300000, paymentIssue: null,
    orderItems: [{ quantity: 2, unitPriceKopecks: 150000, hasBinoculars: false, ticketTypeName: 'Взрослый', walk: WALK }],
  },
  {
    id: 'order-old', createdAt: new Date('2026-06-01T10:00:00Z'), status: 'FAILED',
    expiresAt: new Date('2026-06-01T10:15:00Z'), totalKopecks: 150000, paymentIssue: 'amount mismatch',
    orderItems: [{ quantity: 1, unitPriceKopecks: 150000, hasBinoculars: true, ticketTypeName: null, walk: WALK }],
  },
]

const renderPage = async (id = 'user-1') =>
  render(await resolveServerTree(UserPurchasesPage({ params: Promise.resolve({ id }), searchParams: Promise.resolve({}) })))

beforeEach(() => {
  vi.clearAllMocks()
  prismaMock.user.findFirst.mockResolvedValue(USER)
  prismaMock.order.findMany.mockResolvedValue(ORDERS)
  prismaMock.order.count.mockResolvedValue(ORDERS.length)
})

// Changed with human OK (walk-all-tickets): an unrecognised issue text is explained in Russian
const ISSUE_RU = 'Проблема с оплатой, которую сайт не смог расшифровать. Передайте разработчикам текст: «amount mismatch».'

describe('/admin/users/[id] — not found', () => {
  it('404 when the user does not exist or is soft-deleted', async () => {
    prismaMock.user.findFirst.mockResolvedValue(null)
    await expect(renderPage()).rejects.toThrow('NEXT_NOT_FOUND')
    expect(prismaMock.user.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'user-1', deletedAt: null } })
    )
  })

  it.each(['ADMIN', 'SUPERADMIN'])('404 for a %s account', async (role) => {
    prismaMock.user.findFirst.mockResolvedValue({ ...USER, role })
    await expect(renderPage()).rejects.toThrow('NEXT_NOT_FOUND')
    expect(prismaMock.order.findMany).not.toHaveBeenCalled()
  })
})

// The labelled value next to a <dt> in the user info card
const fieldValue = (label: string) => {
  const term = screen.getAllByRole('term').find(t => t.textContent === label)
  expect(term, `label «${label}»`).toBeDefined()
  return term!.nextElementSibling as HTMLElement
}

describe('/admin/users/[id] — user info', () => {
  it('has a page title and a back link to the list', async () => {
    await renderPage()
    expect(screen.getByRole('heading', { level: 1, name: 'Пользователь' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Пользователи/ })).toHaveAttribute('href', '/admin/users')
  })

  it('labels name and email separately', async () => {
    await renderPage()
    expect(fieldValue('Имя')).toHaveTextContent('Анна')
    expect(fieldValue('Email')).toHaveTextContent('anna@test.com')
  })

  it('shows the registration date under its label', async () => {
    await renderPage()
    expect(fieldValue('Регистрация').querySelector('time')).toHaveAttribute('dateTime', USER.createdAt.toISOString())
  })

  it('status is «Активен» for an active user', async () => {
    await renderPage()
    expect(fieldValue('Статус')).toHaveTextContent('Активен')
    expect(screen.queryByText('Заблокирован')).toBeNull()
  })

  it('status is «Заблокирован» for a blocked user', async () => {
    prismaMock.user.findFirst.mockResolvedValue({ ...USER, blockedAt: new Date() })
    await renderPage()
    expect(fieldValue('Статус')).toHaveTextContent('Заблокирован')
  })
})

describe('/admin/users/[id] — purchases table', () => {
  it('one row per order, newest first, as returned by the query', async () => {
    await renderPage()
    expect(prismaMock.order.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'user-1' }, orderBy: { createdAt: 'desc' } })
    )
    const rows = screen.getAllByRole('row').slice(1)
    expect(rows).toHaveLength(2)
    expect(within(rows[0]).getByText('Оплачен')).toBeInTheDocument()
    expect(within(rows[1]).getByText('Ошибка')).toBeInTheDocument()
  })

  it('shows event link, ticket lines and total', async () => {
    await renderPage()
    const [first, second] = screen.getAllByRole('row').slice(1)
    expect(within(first).getByRole('link', { name: 'Лесная прогулка' })).toHaveAttribute('href', '/admin/walks/walk-1')
    expect(within(first).getByText('«Взрослый» × 2')).toBeInTheDocument()
    expect(within(first).getByText(/3\s000 ₽/)).toBeInTheDocument()
    expect(within(second).getByText(/1 × 1\s500 ₽, с биноклем/)).toBeInTheDocument()
  })

  it('flags orders with a payment issue', async () => {
    await renderPage()
    const [first, second] = screen.getAllByRole('row').slice(1)
    expect(within(first).queryByText('Требует проверки')).toBeNull()
    expect(within(second).getByText('Требует проверки')).toHaveAttribute('title', ISSUE_RU)
  })

  it('«Покупок нет» when the user has no orders', async () => {
    prismaMock.order.findMany.mockResolvedValue([])
    await renderPage()
    expect(screen.getByText('Покупок нет')).toBeInTheDocument()
    expect(screen.queryByRole('table')).toBeNull()
  })
})

describe('/admin/users/[id] — resolved payment issues (resolve-payment-issues SC-16)', () => {
  it('a resolved issue shows «Проблема решена» with the comment instead of «Требует проверки»', async () => {
    prismaMock.order.findMany.mockResolvedValue([
      ORDERS[0],
      { ...ORDERS[1], paymentIssueResolvedAt: new Date('2026-12-11T15:00:00Z'), paymentIssueResolution: 'Вернули разницу' },
    ])
    await renderPage()
    const [, second] = screen.getAllByRole('row').slice(1)
    expect(within(second).getByText('Проблема решена')).toBeInTheDocument()
    expect(within(second).getByText('Вернули разницу')).toBeInTheDocument()
    expect(within(second).queryByText('Требует проверки')).toBeNull()
  })

  it('loads the resolution fields, still without secrets', async () => {
    await renderPage()
    const orderSelect = prismaMock.order.findMany.mock.calls[0][0].select
    expect(orderSelect).toMatchObject({ paymentIssueResolvedAt: true, paymentIssueResolution: true })
  })
})

describe('/admin/users/[id] — order lookup links (admin-order-lookup SC-15)', () => {
  it('shows the payment issue as visible text, not only in a tooltip', async () => {
    await renderPage()
    const [, second] = screen.getAllByRole('row').slice(1)
    expect(within(second).getByText(ISSUE_RU)).toBeInTheDocument()
  })

  it('links each order date to its order page', async () => {
    await renderPage()
    const [first, second] = screen.getAllByRole('row').slice(1)
    expect(within(first).getAllByRole('link').map(a => a.getAttribute('href'))).toContain('/admin/orders/order-new')
    expect(within(second).getAllByRole('link').map(a => a.getAttribute('href'))).toContain('/admin/orders/order-old')
  })
})

describe('/admin/users/[id] — data access', () => {
  it('loads only the fields it shows — never secrets or payment ids', async () => {
    await renderPage()
    const userSelect = prismaMock.user.findFirst.mock.calls[0][0].select
    const orderSelect = prismaMock.order.findMany.mock.calls[0][0].select
    expect(userSelect).toBeDefined()
    expect(orderSelect).toBeDefined()
    const json = JSON.stringify({ userSelect, orderSelect })
    for (const field of ['passwordHash', 'sessionVersion', 'paymentInvId', 'robokassaOpKey']) {
      expect(json).not.toContain(field)
    }
  })
})
