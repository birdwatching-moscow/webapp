import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'

const { prismaMock, notFoundMock } = vi.hoisted(() => ({
  prismaMock: { order: { findUnique: vi.fn() } },
  notFoundMock: vi.fn(() => { throw new Error('NEXT_NOT_FOUND') }),
}))

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))
vi.mock('next/navigation', () => ({ notFound: notFoundMock, redirect: vi.fn() }))
vi.mock('@/hooks/useBrowserTimeZone', () => ({ useBrowserTimeZone: () => 'Europe/Moscow' }))
// The resolve form imports this server action (resolve-payment-issues); mock-only addition.
vi.mock('@/app/admin/orders/_actions', () => ({ resolvePaymentIssue: vi.fn() }))

import AdminOrderPage from '@/app/admin/orders/[id]/page'
import { makeSupportReference } from '@/utils/supportReference'

const UUID = '3f2b8c1e-aaaa-4bbb-8ccc-1234567890ab'
const NOW = new Date('2026-12-12T12:00:00Z')
const WALK = { id: 'walk-1', title: 'Лесная прогулка', startsAt: new Date('2026-12-20T07:00:00Z') }
const ISSUE_RU = 'Мест продано больше, чем есть: на прогулке «Лесная прогулка» оплаченных билетов — 11, а мест — 10.'

const ORDER = {
  id: UUID,
  status: 'PAID',
  totalKopecks: 300000,
  createdAt: new Date('2026-12-10T10:00:00Z'),
  paidAt: new Date('2026-12-10T10:05:00Z'),
  expiresAt: new Date('2026-12-10T10:15:00Z'),
  paymentInvId: BigInt(101),
  robokassaOpKey: 'op-key-1' as string | null,
  paymentIssue: null as string | null,
  _count: { tickets: 3 },
  orderItems: [
    { quantity: 2, unitPriceKopecks: 100000, hasBinoculars: false, ticketTypeName: 'Взрослый', walk: WALK },
    { quantity: 1, unitPriceKopecks: 100000, hasBinoculars: true, ticketTypeName: null, walk: WALK },
  ],
  user: { id: 'user-1', name: 'Анна', email: 'anna@test.com', role: 'USER', deletedAt: null as Date | null },
}

const renderPage = async (id = UUID) => render(await AdminOrderPage({ params: Promise.resolve({ id }) }))

const fieldValue = (label: string) => {
  const term = screen.getAllByRole('term').find(t => t.textContent === label)
  expect(term, `label «${label}»`).toBeDefined()
  return term!.nextElementSibling as HTMLElement
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  vi.clearAllMocks()
  prismaMock.order.findUnique.mockResolvedValue(ORDER)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('/admin/orders/[id] — not found (SC-7)', () => {
  it('404 without querying for a non-uuid id', async () => {
    await expect(renderPage('not-a-uuid')).rejects.toThrow('NEXT_NOT_FOUND')
    expect(prismaMock.order.findUnique).not.toHaveBeenCalled()
  })

  it('404 for an unknown order', async () => {
    prismaMock.order.findUnique.mockResolvedValue(null)
    await expect(renderPage()).rejects.toThrow('NEXT_NOT_FOUND')
  })
})

describe('/admin/orders/[id] — order fields (SC-8)', () => {
  it('shows id, support reference, total, times, payment id and ticket count', async () => {
    await renderPage()
    expect(screen.getByRole('heading', { level: 1, name: 'Заказ' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Покупки/ })).toHaveAttribute('href', '/admin/orders')
    expect(fieldValue('Номер')).toHaveTextContent(UUID)
    expect(fieldValue('Код обращения')).toHaveTextContent(makeSupportReference(UUID))
    expect(fieldValue('Сумма')).toHaveTextContent(/3\s000 ₽/)
    expect(fieldValue('Создан').querySelector('time')).toHaveAttribute('dateTime', ORDER.createdAt.toISOString())
    expect(fieldValue('Оплачен').querySelector('time')).toHaveAttribute('dateTime', ORDER.paidAt.toISOString())
    expect(fieldValue('Оплатить до').querySelector('time')).toHaveAttribute('dateTime', ORDER.expiresAt.toISOString())
    expect(fieldValue('Счёт Robokassa')).toHaveTextContent('101')
    expect(fieldValue('OpKey Robokassa')).toHaveTextContent('op-key-1')
    expect(fieldValue('Билетов')).toHaveTextContent('3')
  })

  it('shows «—» for a missing payment time and OpKey (robokassa-payment SC46)', async () => {
    prismaMock.order.findUnique.mockResolvedValue({ ...ORDER, status: 'PENDING', paidAt: null, robokassaOpKey: null })
    await renderPage()
    expect(fieldValue('Оплачен')).toHaveTextContent('—')
    expect(fieldValue('Счёт Robokassa')).toHaveTextContent('101')
    expect(fieldValue('OpKey Robokassa')).toHaveTextContent('—')
  })
})

describe('/admin/orders/[id] — status (SC-9)', () => {
  it('an AWAITING_PAYMENT order past its hold reads «Истёк»', async () => {
    prismaMock.order.findUnique.mockResolvedValue({ ...ORDER, status: 'AWAITING_PAYMENT', paidAt: null })
    await renderPage()
    expect(fieldValue('Статус')).toHaveTextContent('Истёк')
  })

  it('a PAID order past its hold still reads «Оплачен»', async () => {
    await renderPage()
    expect(fieldValue('Статус')).toHaveTextContent('Оплачен')
  })
})

describe('/admin/orders/[id] — payment issue (SC-10)', () => {
  // Changed with human OK (walk-all-tickets, 2026-12-14): admins don't read English, so the issue is shown in Russian.
  it('shows the issue in Russian, with the walk name linked and «Что делать?»', async () => {
    prismaMock.order.findUnique.mockResolvedValue({ ...ORDER, paymentIssue: 'Oversold: walk walk-1 has 11 paid tickets for capacity 10' })
    await renderPage()
    const block = screen.getByText('Требует проверки').closest('section') as HTMLElement
    expect(block).toHaveTextContent(ISSUE_RU)
    expect(block).not.toHaveTextContent('Oversold')
    expect(within(block).getByRole('link', { name: 'Лесная прогулка' })).toHaveAttribute('href', '/admin/walks/walk-1')
    expect(within(block).getByRole('link', { name: 'Что делать?' })).toHaveAttribute('href', '/admin/help#payment-issue')
  })

  it('has no issue block without an issue', async () => {
    await renderPage()
    expect(screen.queryByText('Требует проверки')).toBeNull()
  })
})

describe('/admin/orders/[id] — items (SC-11)', () => {
  it('one row per item with the walk link, date and ticket line', async () => {
    await renderPage()
    const rows = screen.getAllByRole('row').slice(1)
    expect(rows).toHaveLength(2)
    expect(within(rows[0]).getByRole('link', { name: 'Лесная прогулка' })).toHaveAttribute('href', '/admin/walks/walk-1')
    expect(within(rows[0]).getByText('«Взрослый» × 2')).toBeInTheDocument()
    expect(rows[0].querySelector('time')).toHaveAttribute('dateTime', WALK.startsAt.toISOString())
    expect(within(rows[1]).getByText(/1 × 1\s000 ₽, с биноклем/)).toBeInTheDocument()
  })
})

describe('/admin/orders/[id] — buyer (SC-12)', () => {
  it('shows name and email with a link to the user page', async () => {
    await renderPage()
    expect(fieldValue('Покупатель')).toHaveTextContent('Анна')
    expect(fieldValue('Email')).toHaveTextContent('anna@test.com')
    expect(screen.getByRole('link', { name: 'Анна' })).toHaveAttribute('href', '/admin/users/user-1')
  })

  it('no user link and «(удалён)» for a deleted buyer', async () => {
    prismaMock.order.findUnique.mockResolvedValue({ ...ORDER, user: { ...ORDER.user, deletedAt: new Date('2026-12-11T00:00:00Z') } })
    await renderPage()
    expect(screen.queryByRole('link', { name: /Анна/ })).toBeNull()
    expect(fieldValue('Покупатель')).toHaveTextContent('Анна (удалён)')
  })

  it.each(['ADMIN', 'SUPERADMIN'])('no user link for a %s buyer', async (role) => {
    prismaMock.order.findUnique.mockResolvedValue({ ...ORDER, user: { ...ORDER.user, role } })
    await renderPage()
    expect(screen.queryByRole('link', { name: 'Анна' })).toBeNull()
    expect(fieldValue('Покупатель')).toHaveTextContent('Анна')
  })
})

describe('/admin/orders/[id] — data access (SC-13)', () => {
  it('selects only the fields it shows', async () => {
    await renderPage()
    const { where, select } = prismaMock.order.findUnique.mock.calls[0][0]
    expect(where).toEqual({ id: UUID })
    // Changed with human OK (resolve-payment-issues SC-14): three resolution fields added.
    // Changed with human OK (order-source-tracking SC-22): four source fields added.
    // Changed with human OK (robokassa-payment SC46, spec approved): yooKassaPaymentId -> paymentInvId, robokassaOpKey.
    expect(Object.keys(select).sort()).toEqual([
      '_count', 'campaign', 'createdAt', 'expiresAt', 'id', 'medium', 'orderItems', 'paidAt', 'paymentInvId', 'paymentIssue',
      'paymentIssueResolution', 'paymentIssueResolvedAt', 'paymentIssueResolvedBy',
      'referrerHost', 'robokassaOpKey', 'source', 'status', 'totalKopecks', 'user',
    ])
    expect(select.paymentIssueResolvedBy).toEqual({ select: { name: true } })
    expect(Object.keys(select.user.select).sort()).toEqual(['deletedAt', 'email', 'id', 'name', 'role'])
    expect(JSON.stringify(select)).not.toMatch(/passwordHash|sessionVersion/)
  })
})

describe('/admin/orders/[id] — resolving the issue (resolve-payment-issues SC-12, SC-13)', () => {
  const ISSUE = 'Oversold: walk walk-1 has 11 paid tickets for capacity 10'

  it('an open issue shows the issue and the resolve form', async () => {
    prismaMock.order.findUnique.mockResolvedValue({ ...ORDER, paymentIssue: ISSUE, paymentIssueResolvedAt: null, paymentIssueResolution: null, paymentIssueResolvedBy: null })
    await renderPage()
    expect(screen.getByText('Требует проверки')).toBeInTheDocument()
    expect(screen.getByText('Требует проверки').closest('section')).toHaveTextContent(ISSUE_RU)
    const comment = screen.getByRole('textbox', { name: 'Что сделано (комментарий)' })
    expect(comment).toHaveAttribute('maxLength', '500')
    expect(comment).toBeRequired()
    expect(screen.getByRole('button', { name: 'Отметить решённым' })).toBeInTheDocument()
  })

  it('no issue → no block and no form', async () => {
    await renderPage()
    expect(screen.queryByRole('button', { name: 'Отметить решённым' })).toBeNull()
    expect(screen.queryByText('Проблема решена')).toBeNull()
  })

  it('a resolved issue shows who resolved it, when and why — and no form', async () => {
    const resolvedAt = new Date('2026-12-11T15:00:00Z')
    prismaMock.order.findUnique.mockResolvedValue({
      ...ORDER, paymentIssue: ISSUE,
      paymentIssueResolvedAt: resolvedAt, paymentIssueResolution: 'Перенесли на другую дату', paymentIssueResolvedBy: { name: 'Мария' },
    })
    const { container } = await renderPage()
    expect(screen.getByText('Проблема решена')).toBeInTheDocument()
    expect(screen.getByText('Проблема решена').closest('section')).toHaveTextContent(ISSUE_RU)
    expect(container.textContent).not.toContain('Oversold')
    expect(container.textContent).toMatch(/Решено/)
    expect(container.textContent).toContain('Мария')
    expect(container.textContent).toContain('Перенесли на другую дату')
    expect(container.querySelector(`time[dateTime="${resolvedAt.toISOString()}"]`)).not.toBeNull()
    expect(screen.queryByText('Требует проверки')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Отметить решённым' })).toBeNull()
  })

  it('says «администратор» when the resolver account is gone', async () => {
    prismaMock.order.findUnique.mockResolvedValue({
      ...ORDER, paymentIssue: ISSUE,
      paymentIssueResolvedAt: new Date('2026-12-11T15:00:00Z'), paymentIssueResolution: 'Вернули деньги', paymentIssueResolvedBy: null,
    })
    const { container } = await renderPage()
    expect(container.textContent).toContain('администратор')
  })
})
