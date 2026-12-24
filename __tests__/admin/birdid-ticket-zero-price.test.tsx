import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import type { ComponentProps } from 'react'

// Bird ID: its ticket types have a price only (no «Количество»). A price of 0 is marked invalid
// with a price-only message, and «Сохранить» does not save.

const { saveBirdIdMock } = vi.hoisted(() => ({ saveBirdIdMock: vi.fn() }))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => ({ get: () => null }),
}))
vi.mock('@/app/admin/birdid/_actions', () => ({ saveBirdId: saveBirdIdMock }))

import { BirdIdEditForm } from '@/app/admin/birdid/BirdIdEditForm'

type Props = ComponentProps<typeof BirdIdEditForm>

const PRICE_ERROR = 'Цена билета должна быть больше 0'

const initial = {
  id: 'singleton',
  title: 'Bird ID',
  formUrl: 'https://forms.example.com/birdid',
  startsAt: '2030-03-01',
  endsAt: '2030-05-01',
  durationDays: 62,
  durationHours: 40,
  difficulty: 2,
  schedule: 'По субботам',
  seminars: 'Лекции',
  includedInPrice: [],
  notIncluded: [],
  registrationDeadline: '2030-02-20',
  registrationOpen: true,
  teamMemberIds: [1],
  ticketTypes: [{ name: 'Стандартный', priceKopecks: 1_500_000, capacity: 0, description: null, sortOrder: 0 }],
} as Props['initial']

const priceInput = () => screen.getAllByPlaceholderText('Не указана')[0] as HTMLInputElement

beforeEach(() => {
  vi.clearAllMocks()
  window.scrollTo = vi.fn()
})

describe('Bird ID ticket price — no zero', () => {
  it('a price of 0 is marked invalid with the price-only message', () => {
    render(<BirdIdEditForm initial={initial} guides={[{ id: 1, name: 'Алексей' }]} />)
    fireEvent.change(priceInput(), { target: { value: '0' } })
    expect(priceInput()).toHaveAttribute('aria-invalid', 'true')
    expect(priceInput()).toHaveAccessibleDescription(PRICE_ERROR)
    expect(screen.queryByText('Цена и количество билета должны быть больше 0')).toBeNull()
  })

  it('«Сохранить» does not save while the price is 0', () => {
    render(<BirdIdEditForm initial={initial} guides={[{ id: 1, name: 'Алексей' }]} />)
    fireEvent.change(priceInput(), { target: { value: '0' } })
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
    expect(saveBirdIdMock).not.toHaveBeenCalled()
  })

  it('a positive price saves', () => {
    saveBirdIdMock.mockResolvedValue(undefined)
    render(<BirdIdEditForm initial={initial} guides={[{ id: 1, name: 'Алексей' }]} />)
    fireEvent.change(priceInput(), { target: { value: '20000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
    expect(saveBirdIdMock).toHaveBeenCalled()
  })
})
