import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import type { ComponentProps } from 'react'

// Walk edit form: total seats (sum of «Количество») is checked against sold tickets while typing.

const { updateWalkFullMock } = vi.hoisted(() => ({ updateWalkFullMock: vi.fn() }))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => ({ get: () => null }),
}))
vi.mock('@/app/admin/walks/_actions', () => ({
  updateWalkFull: updateWalkFullMock,
  createWalkFull: vi.fn(),
  publishWalk: vi.fn(),
  cancelWalk: vi.fn(),
  deleteWalk: vi.fn(),
  reactivateWalk: vi.fn(),
  copyWalk: vi.fn(),
  getWalkTickets: vi.fn().mockResolvedValue([]),
  exportWalkParticipants: vi.fn(),
}))

import { WalkEditForm } from '@/app/admin/walks/[id]/WalkEditForm'

type Props = ComponentProps<typeof WalkEditForm>

const walk = (overrides: Record<string, unknown> = {}) => ({
  id: 'walk-1',
  title: 'Утки',
  subtitle: null,
  description: '',
  startsAt: '',
  endsAt: '',
  location: '',
  coverPhotoUrl: '',
  coverPhotoCredit: null,
  guideId: 1,
  status: 'DRAFT',
  reminderDaysBefore: null,
  ticketDateTime: null,
  meetingPoint: null,
  directions: null,
  accompaniment: null,
  importantInfo: null,
  ticketTypes: [
    { name: 'Взрослый', priceKopecks: 50000, capacity: 6, description: null },
    { name: 'Детский', priceKopecks: 25000, capacity: 4, description: null },
  ],
  soldTickets: 8,
  ...overrides,
}) as unknown as Props['walk']

const GUIDES = [{ id: 1, name: 'Алексей' }] as Props['guides']

const renderForm = (overrides: Record<string, unknown> = {}) =>
  render(<WalkEditForm walk={walk(overrides)} guides={GUIDES} />)

/** «Количество» inputs, one per ticket type (placeholder «0»). */
const capacityInputs = () => screen.getAllByPlaceholderText('0') as HTMLInputElement[]
const setCapacity = (index: number, value: string) =>
  fireEvent.change(capacityInputs()[index], { target: { value } })

const BELOW_SOLD = (total: number) => `Мест всего (${total}) меньше, чем уже продано билетов (8)`

beforeEach(() => {
  vi.clearAllMocks()
})

describe('walk capacity vs sold tickets — live check', () => {
  it('shows how many tickets are already sold', () => {
    renderForm()
    expect(screen.getByText('Продано билетов: 8')).toBeInTheDocument()
  })

  it('no sold-tickets note when nothing is sold', () => {
    renderForm({ soldTickets: 0 })
    expect(screen.queryByText(/Продано билетов/)).toBeNull()
  })

  it('no error while the total covers the sold tickets', () => {
    renderForm()
    expect(screen.queryByRole('alert')).toBeNull()
    for (const input of capacityInputs()) expect(input).not.toHaveAttribute('aria-invalid')
  })

  it('shows the error as soon as the total drops below sold', () => {
    renderForm()
    setCapacity(0, '3')
    expect(screen.getByRole('alert')).toHaveTextContent(BELOW_SOLD(7))
    for (const input of capacityInputs()) expect(input).toHaveAttribute('aria-invalid', 'true')
  })

  it('the error disappears once the total is raised back', () => {
    renderForm()
    setCapacity(0, '3')
    setCapacity(1, '5')
    expect(screen.queryByText(/меньше, чем уже продано/)).toBeNull()
    for (const input of capacityInputs()) expect(input).not.toHaveAttribute('aria-invalid')
  })

  it('removing a ticket type also triggers it', () => {
    renderForm()
    fireEvent.click(screen.getAllByRole('button', { name: 'Удалить тип билета' })[0])
    expect(screen.getByRole('alert')).toHaveTextContent(BELOW_SOLD(4))
  })

  it('save is blocked while the total is below sold', () => {
    renderForm()
    setCapacity(0, '3')
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
    expect(updateWalkFullMock).not.toHaveBeenCalled()
  })

  it('without soldTickets the form treats it as nothing sold', () => {
    renderForm({ soldTickets: undefined })
    setCapacity(0, '0')
    expect(screen.queryByText(/меньше, чем уже продано/)).toBeNull()
  })
})
