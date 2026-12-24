import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import type { ComponentProps } from 'react'

// Walk and expedition forms: a ticket's «Цена (₽)» or «Количество» of 0 is marked invalid
// while typing, and create / save / publish are blocked until it is fixed.

const { walkActions, expeditionActions } = vi.hoisted(() => ({
  walkActions: {
    updateWalkFull: vi.fn(), createWalkFull: vi.fn(), publishWalk: vi.fn(), cancelWalk: vi.fn(),
    deleteWalk: vi.fn(), reactivateWalk: vi.fn(), copyWalk: vi.fn(),
    getWalkTickets: vi.fn().mockResolvedValue([]), exportWalkParticipants: vi.fn(),
  },
  expeditionActions: {
    updateExpedition: vi.fn(), createExpedition: vi.fn(), publishExpedition: vi.fn(), cancelExpedition: vi.fn(),
    deleteExpedition: vi.fn(), reactivateExpedition: vi.fn(), copyExpedition: vi.fn(),
  },
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => ({ get: () => null }),
}))
vi.mock('@/app/admin/walks/_actions', () => walkActions)
vi.mock('@/app/admin/expeditions/_actions', () => expeditionActions)

import { WalkNewForm } from '@/app/admin/walks/new/WalkNewForm'
import { WalkEditForm } from '@/app/admin/walks/[id]/WalkEditForm'
import { ExpeditionNewForm } from '@/app/admin/expeditions/new/ExpeditionNewForm'
import { ExpeditionEditForm } from '@/app/admin/expeditions/[id]/ExpeditionEditForm'

const ZERO_ERROR = 'Цена и количество билета должны быть больше 0'

type WalkProps = ComponentProps<typeof WalkEditForm>
type ExpeditionProps = ComponentProps<typeof ExpeditionEditForm>
const GUIDES = [{ id: 1, name: 'Алексей' }] as WalkProps['guides']

const priceInput = () => screen.getAllByPlaceholderText('Не указана')[0] as HTMLInputElement
const capacityInput = () => screen.getAllByPlaceholderText('0')[0] as HTMLInputElement
const type = (input: HTMLInputElement, value: string) => fireEvent.change(input, { target: { value } })
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

const walk = (status = 'DRAFT') => ({
  id: 'walk-1', title: 'Утки', subtitle: 'Для новичков', description: 'Смотрим уток.',
  startsAt: '2030-06-01T09:00', endsAt: '2030-06-01T11:00', location: 'Царицыно',
  coverPhotoUrl: 'https://example.com/duck.jpg', coverPhotoCredit: 'Фото: Иван', guideId: 1, status,
  reminderDaysBefore: null, ticketDateTime: '1 июня', meetingPoint: 'У входа', directions: 'От метро',
  accompaniment: 'Гид', importantInfo: 'Тёплая одежда',
  ticketTypes: [{ name: 'Взрослый', priceKopecks: 150000, capacity: 10, description: null }],
}) as unknown as WalkProps['walk']

const expedition = () => ({
  id: 'exp-1', title: 'Байкал', description: '', startsAt: '2030-06-01', endsAt: '2030-06-05',
  coverPhotoUrl: '', coverPhotoCredit: null, galleryItems: [], checklistItems: [], durationDays: null,
  aboutTitle: null, aboutText: null, difficulty: null, includedItems: [], excludedItems: [],
  ticketTypes: [{ key: 't1', name: 'Стандартный', priceRub: '1000', capacity: '10', description: '' }],
  totalSpots: 10, spotsLeft: 10, status: 'DRAFT', guideIds: [], days: [],
}) as unknown as ExpeditionProps['expedition']

beforeEach(() => {
  vi.clearAllMocks()
  window.scrollTo = vi.fn()
})

describe('ticket inputs — minimum 1', () => {
  it('price and quantity inputs have min="1"', () => {
    render(<WalkNewForm guides={GUIDES} />)
    expect(priceInput()).toHaveAttribute('min', '1')
    expect(capacityInput()).toHaveAttribute('min', '1')
  })
})

describe('new walk form', () => {
  const fillRequired = () => {
    const { container } = render(<WalkNewForm guides={GUIDES} />)
    type(screen.getByLabelText(/Название/) as HTMLInputElement, 'Утки')
    type(container.querySelector('input[type="datetime-local"]') as HTMLInputElement, '2030-06-01T09:00')
  }

  it('a quantity of 0 is marked invalid and explained', () => {
    fillRequired()
    type(capacityInput(), '0')
    expect(capacityInput()).toHaveAttribute('aria-invalid', 'true')
    expect(capacityInput()).toHaveAccessibleDescription(ZERO_ERROR)
    expect(screen.getByRole('alert')).toHaveTextContent(ZERO_ERROR)
  })

  it('a price of 0 is marked invalid', () => {
    fillRequired()
    type(priceInput(), '0')
    expect(priceInput()).toHaveAttribute('aria-invalid', 'true')
    expect(priceInput()).toHaveAccessibleDescription(ZERO_ERROR)
  })

  it('«Создать черновик» does not create while a 0 is entered', () => {
    fillRequired()
    type(capacityInput(), '0')
    click('Создать черновик')
    expect(walkActions.createWalkFull).not.toHaveBeenCalled()
  })

  it('the error clears once the value is fixed', () => {
    fillRequired()
    type(capacityInput(), '0')
    type(capacityInput(), '5')
    expect(capacityInput()).not.toHaveAttribute('aria-invalid')
    expect(screen.queryByText(ZERO_ERROR)).toBeNull()
  })

  it('empty price and quantity are still allowed for a draft', () => {
    fillRequired()
    expect(screen.queryByText(ZERO_ERROR)).toBeNull()
    expect(priceInput()).not.toHaveAttribute('aria-invalid')
  })
})

describe('walk edit form', () => {
  it('save is blocked while a price is 0', () => {
    render(<WalkEditForm walk={walk('ACTIVE')} guides={GUIDES} />)
    type(priceInput(), '0')
    click('Сохранить')
    expect(walkActions.updateWalkFull).not.toHaveBeenCalled()
    expect(priceInput()).toHaveAttribute('aria-invalid', 'true')
  })
})

describe('new expedition form', () => {
  it('«Создать черновик» does not create while a quantity is 0', () => {
    const { container } = render(<ExpeditionNewForm guides={[]} />)
    type(screen.getByLabelText(/Название/) as HTMLInputElement, 'Байкал')
    type(container.querySelector('input[type="date"]') as HTMLInputElement, '2030-06-01')
    type(screen.getAllByPlaceholderText('Название типа')[0] as HTMLInputElement, 'Стандартный')
    type(capacityInput(), '0')
    expect(capacityInput()).toHaveAttribute('aria-invalid', 'true')
    click('Создать черновик')
    expect(expeditionActions.createExpedition).not.toHaveBeenCalled()
  })
})

describe('expedition edit form', () => {
  it('save is blocked while a price is 0', () => {
    render(<ExpeditionEditForm expedition={expedition()} guides={[]} />)
    type(priceInput(), '0')
    click('Сохранить')
    expect(expeditionActions.updateExpedition).not.toHaveBeenCalled()
    expect(priceInput()).toHaveAttribute('aria-invalid', 'true')
  })
})

describe('reopened draft with 0 stored seats', () => {
  it('shows «Количество» empty and does not block saving', () => {
    walkActions.updateWalkFull.mockResolvedValue({ ok: true })
    const draft = { ...walk('DRAFT'), ticketTypes: [{ name: 'Стандартный', priceKopecks: null, capacity: 0, description: null }] }
    render(<WalkEditForm walk={draft as WalkProps['walk']} guides={GUIDES} />)
    expect(capacityInput()).toHaveValue(null)
    expect(screen.queryByText(ZERO_ERROR)).toBeNull()
  })
})
