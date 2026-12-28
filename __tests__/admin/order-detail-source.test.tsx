import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: { order: { findUnique: vi.fn() } },
}))

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))
vi.mock('next/navigation', () => ({ notFound: vi.fn(() => { throw new Error('NEXT_NOT_FOUND') }), redirect: vi.fn() }))
vi.mock('@/hooks/useBrowserTimeZone', () => ({ useBrowserTimeZone: () => 'Europe/Moscow' }))
vi.mock('@/app/admin/orders/_actions', () => ({ resolvePaymentIssue: vi.fn() }))

import AdminOrderPage from '@/app/admin/orders/[id]/page'

const UUID = '3f2b8c1e-aaaa-4bbb-8ccc-1234567890ab'
const WALK = { id: 'walk-1', title: 'Лесная прогулка', startsAt: new Date('2026-12-20T07:00:00Z') }
const ORDER = {
  id: UUID,
  status: 'PAID',
  totalKopecks: 100000,
  createdAt: new Date('2026-12-10T10:00:00Z'),
  paidAt: new Date('2026-12-10T10:05:00Z'),
  expiresAt: new Date('2026-12-10T10:15:00Z'),
  paymentInvId: BigInt(101),
  robokassaOpKey: null,
  paymentIssue: null,
  _count: { tickets: 1 },
  orderItems: [{ quantity: 1, unitPriceKopecks: 100000, hasBinoculars: false, ticketTypeName: null, walk: WALK }],
  user: { id: 'user-1', name: 'Анна', email: 'anna@test.com', role: 'USER', deletedAt: null },
  source: null as string | null,
  medium: null as string | null,
  campaign: null as string | null,
  referrerHost: null as string | null,
}

const renderPage = async () => render(await AdminOrderPage({ params: Promise.resolve({ id: UUID }) }))

const sourceValue = () => {
  const term = screen.getAllByRole('term').find(t => t.textContent === 'Источник')
  expect(term).toBeDefined()
  return term!.nextElementSibling as HTMLElement
}

beforeEach(() => {
  vi.clearAllMocks()
  prismaMock.order.findUnique.mockResolvedValue(ORDER)
})

describe('/admin/orders/[id] — «Источник» (SC-22)', () => {
  it('selects the four source fields', async () => {
    await renderPage()
    const { select } = prismaMock.order.findUnique.mock.calls[0][0]
    expect(select).toMatchObject({ source: true, medium: true, campaign: true, referrerHost: true })
  })

  it('shows the channel and the recorded values', async () => {
    prismaMock.order.findUnique.mockResolvedValue({
      ...ORDER, source: 'tg', medium: 'post', campaign: 'dekabr-progulki', referrerHost: 't.me',
    })
    await renderPage()
    const value = sourceValue()
    expect(value).toHaveTextContent('Telegram')
    for (const part of ['tg', 'post', 'dekabr-progulki', 't.me']) expect(value).toHaveTextContent(part)
  })

  it('nothing recorded → «Прямой заход / неизвестно»', async () => {
    await renderPage()
    expect(sourceValue()).toHaveTextContent('Прямой заход / неизвестно')
  })

  it('a stored value is rendered as text, never as markup', async () => {
    prismaMock.order.findUnique.mockResolvedValue({ ...ORDER, source: '<b>x</b>' })
    await renderPage()
    expect(sourceValue()).toHaveTextContent('<b>x</b>')
    expect(sourceValue().querySelector('b')).toBeNull()
  })
})
