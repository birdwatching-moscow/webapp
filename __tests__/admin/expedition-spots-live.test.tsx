import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import type { ComponentProps } from 'react'

// Expedition edit form: «Мест осталось» is checked against «Мест всего» while typing.

const { updateExpeditionMock } = vi.hoisted(() => ({ updateExpeditionMock: vi.fn() }))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => ({ get: () => null }),
}))
vi.mock('@/app/admin/expeditions/_actions', () => ({
  updateExpedition: updateExpeditionMock,
  publishExpedition: vi.fn(),
  cancelExpedition: vi.fn(),
  deleteExpedition: vi.fn(),
  reactivateExpedition: vi.fn(),
  copyExpedition: vi.fn(),
}))

import { ExpeditionEditForm } from '@/app/admin/expeditions/[id]/ExpeditionEditForm'

type Props = ComponentProps<typeof ExpeditionEditForm>

const TOO_MANY = 'Не может быть больше, чем мест всего (11)'

const expedition = (overrides: Record<string, unknown> = {}) => ({
  id: 'exp-1',
  title: 'Байкал',
  description: '',
  startsAt: '',
  endsAt: '',
  coverPhotoUrl: '',
  coverPhotoCredit: null,
  galleryItems: [],
  checklistItems: [],
  durationDays: null,
  aboutTitle: null,
  aboutText: null,
  difficulty: null,
  includedItems: [],
  excludedItems: [],
  ticketTypes: [{ key: 't1', name: 'Стандартный', priceRub: '1000', capacity: '11', description: '' }],
  totalSpots: 11,
  spotsLeft: 11,
  status: 'DRAFT',
  guideIds: [],
  days: [],
  ...overrides,
}) as unknown as Props['expedition']

const spotsLeftInput = () => screen.getByLabelText('Мест осталось') as HTMLInputElement
const typeSpotsLeft = (value: string) => fireEvent.change(spotsLeftInput(), { target: { value } })

beforeEach(() => {
  vi.clearAllMocks()
})

describe('«Мест осталось» live check', () => {
  it('no error for a valid value', () => {
    render(<ExpeditionEditForm expedition={expedition()} guides={[]} />)
    expect(screen.queryByText(TOO_MANY)).toBeNull()
    expect(spotsLeftInput()).not.toHaveAttribute('aria-invalid')
  })

  it('shows the error as soon as the value exceeds the total', () => {
    render(<ExpeditionEditForm expedition={expedition()} guides={[]} />)
    typeSpotsLeft('12')
    expect(screen.getByText(TOO_MANY)).toBeInTheDocument()
    expect(spotsLeftInput()).toHaveAttribute('aria-invalid', 'true')
    expect(spotsLeftInput()).toHaveAccessibleDescription(TOO_MANY)
  })

  it('the error disappears once the value is fixed', () => {
    render(<ExpeditionEditForm expedition={expedition()} guides={[]} />)
    typeSpotsLeft('12')
    typeSpotsLeft('11')
    expect(screen.queryByText(TOO_MANY)).toBeNull()
    expect(spotsLeftInput()).not.toHaveAttribute('aria-invalid')
  })

  it('is shown when the form opens with an already invalid value', () => {
    render(<ExpeditionEditForm expedition={expedition({ spotsLeft: 12 })} guides={[]} />)
    expect(screen.getByText(TOO_MANY)).toBeInTheDocument()
  })

  it('reacts to lowering a ticket type capacity (the total changes)', () => {
    render(<ExpeditionEditForm expedition={expedition()} guides={[]} />)
    // The ticket type «Количество» input (placeholder «0»); «Мест осталось» has none
    fireEvent.change(screen.getByPlaceholderText('0'), { target: { value: '10' } })
    expect(screen.getByText('Не может быть больше, чем мест всего (10)')).toBeInTheDocument()
  })

  it('the input is capped at the total for the browser spinner', () => {
    render(<ExpeditionEditForm expedition={expedition()} guides={[]} />)
    expect(spotsLeftInput()).toHaveAttribute('max', '11')
    expect(spotsLeftInput()).toHaveAttribute('min', '0')
  })

  it('save is blocked while the value is invalid', () => {
    render(<ExpeditionEditForm expedition={expedition()} guides={[]} />)
    typeSpotsLeft('12')
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
    expect(updateExpeditionMock).not.toHaveBeenCalled()
  })
})
