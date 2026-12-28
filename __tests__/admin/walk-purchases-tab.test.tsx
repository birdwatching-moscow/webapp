import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'

// walk-all-tickets SC6–SC9: the «Билеты» tab lists every purchase with its state.

const { getWalkPurchasesMock } = vi.hoisted(() => ({ getWalkPurchasesMock: vi.fn() }))

vi.mock('@/app/admin/walks/_actions', () => ({
  getWalkPurchases: getWalkPurchasesMock,
  exportWalkParticipants: vi.fn(),
}))

import { WalkTicketsTab } from '@/app/admin/walks/_sections/WalkTicketsTab'
import type { WalkPurchaseRow } from '@/app/admin/walks/_actions'

const row = (over: Partial<WalkPurchaseRow>): WalkPurchaseRow => ({
  orderId: 'o-1',
  buyerName: 'Анна',
  buyerEmail: 'anna@test.com',
  ticketTypeName: 'Взрослый',
  quantity: 1,
  amountKopecks: 150_000,
  orderStatus: 'PAID',
  state: 'paid',
  createdAt: '2026-12-01T10:00:00.000Z',
  paidAt: '2026-12-01T10:05:00.000Z',
  expiresAt: '2026-12-01T10:15:00.000Z',
  hasBinoculars: null,
  needsCheck: false,
  ...over,
})

const PURCHASES = [
  row({ orderId: 'paid-1', buyerName: 'Анна', quantity: 3 }),
  row({ orderId: 'held-1', buyerName: 'Борис', state: 'held', orderStatus: 'AWAITING_PAYMENT', paidAt: null, quantity: 2,
    expiresAt: new Date(Date.now() + 10 * 60_000).toISOString() }),
  row({ orderId: 'failed-1', buyerName: 'Вера', state: 'failed', orderStatus: 'FAILED', paidAt: null }),
  row({ orderId: 'failed-2', buyerName: 'Глеб', state: 'failed', orderStatus: 'EXPIRED', paidAt: null }),
]

const renderTab = async (rows = PURCHASES, capacity = 10) => {
  getWalkPurchasesMock.mockResolvedValue({ capacity, rows })
  render(<WalkTicketsTab walkId="walk-1" />)
  await screen.findByRole('table')
}

const bodyRows = () => within(screen.getByRole('table')).getAllByRole('row').slice(1)
const rowOf = (name: string) => screen.getByText(name, { selector: 'td' }).closest('tr') as HTMLElement

beforeEach(() => {
  vi.clearAllMocks()
})

describe('purchases list (SC6)', () => {
  it('shows one row per purchase, held and failed included', async () => {
    await renderTab()
    expect(bodyRows()).toHaveLength(4)
  })

  it('labels each row by state', async () => {
    await renderTab()
    expect(within(rowOf('Анна')).getByText('Оплачен')).toBeInTheDocument()
    expect(within(rowOf('Борис')).getByText(/^Бронь до \d\d:\d\d$/)).toBeInTheDocument()
    expect(within(rowOf('Вера')).getByText('Ошибка оплаты')).toBeInTheDocument()
    expect(within(rowOf('Глеб')).getByText('Бронь истекла')).toBeInTheDocument()
  })

  it('shows the ticket count and the order link', async () => {
    await renderTab()
    expect(within(rowOf('Анна')).getByText('3')).toBeInTheDocument()
    expect(within(rowOf('Борис')).getByRole('link', { name: 'Заказ' })).toHaveAttribute('href', '/admin/orders/held-1')
  })

  it('«Покупок пока нет» when there is nothing at all', async () => {
    getWalkPurchasesMock.mockResolvedValue({ capacity: 10, rows: [] })
    render(<WalkTicketsTab walkId="walk-1" />)
    expect(await screen.findByText('Покупок пока нет')).toBeInTheDocument()
  })
})

describe('summary (SC7)', () => {
  it('counts tickets for paid and held, rows for failed', async () => {
    await renderTab()
    const summary = screen.getByTestId('purchases-summary')
    expect(summary).toHaveTextContent('Мест: 10')
    expect(summary).toHaveTextContent('Оплачено: 3')
    expect(summary).toHaveTextContent('В брони: 2')
    expect(summary).toHaveTextContent('Свободно: 5')
    expect(summary).toHaveTextContent('Неудачных покупок: 2')
  })

  it('«Свободно» never goes below 0 when oversold', async () => {
    await renderTab(PURCHASES, 4)
    expect(screen.getByTestId('purchases-summary')).toHaveTextContent('Свободно: 0')
  })
})

describe('filter (SC8)', () => {
  const chip = (name: RegExp) => screen.getByRole('button', { name })

  it('shows chips with row counts; «Все» is pressed by default', async () => {
    await renderTab()
    expect(chip(/^Все \(4\)$/)).toHaveAttribute('aria-pressed', 'true')
    expect(chip(/^Оплачены \(1\)$/)).toHaveAttribute('aria-pressed', 'false')
    expect(chip(/^Бронь \(1\)$/)).toBeInTheDocument()
    expect(chip(/^Неудачные \(2\)$/)).toBeInTheDocument()
  })

  it('«Бронь» shows only held rows', async () => {
    await renderTab()
    fireEvent.click(chip(/^Бронь/))
    expect(chip(/^Бронь/)).toHaveAttribute('aria-pressed', 'true')
    expect(chip(/^Все/)).toHaveAttribute('aria-pressed', 'false')
    expect(bodyRows()).toHaveLength(1)
    expect(rowOf('Борис')).toBeInTheDocument()
  })

  it('«Неудачные» shows failed rows only', async () => {
    await renderTab()
    fireEvent.click(chip(/^Неудачные/))
    expect(bodyRows().map(r => within(r).getAllByRole('cell')[0].textContent)).toEqual(['Вера', 'Глеб'])
  })

  it('an empty filter says so', async () => {
    await renderTab([row({ orderId: 'paid-1' })])
    fireEvent.click(chip(/^Бронь/))
    expect(screen.getByText('Нет покупок с таким статусом')).toBeInTheDocument()
  })
})

describe('needs-check badge (SC9)', () => {
  it('only on purchases with an unresolved payment issue, linking to the order', async () => {
    await renderTab([
      row({ orderId: 'issue', buyerName: 'Анна', needsCheck: true }),
      row({ orderId: 'ok', buyerName: 'Борис' }),
    ])
    const badge = within(rowOf('Анна')).getByRole('link', { name: 'Требует проверки' })
    expect(badge).toHaveAttribute('href', '/admin/orders/issue')
    expect(within(rowOf('Борис')).queryByText('Требует проверки')).toBeNull()
  })
})
