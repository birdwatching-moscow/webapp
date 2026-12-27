import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import type { ComponentProps } from 'react'

// A published (ACTIVE) walk or expedition can't be saved while any field marked
// required is empty. Covers the gaps: the walk title, and every expedition day.

const { updateWalkFullMock, updateExpeditionMock } = vi.hoisted(() => ({
  updateWalkFullMock: vi.fn(),
  updateExpeditionMock: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => ({ get: () => null }),
}))
vi.mock('@/app/admin/walks/_actions', () => ({
  updateWalkFull: updateWalkFullMock,
  publishWalk: vi.fn(),
  cancelWalk: vi.fn(),
  deleteWalk: vi.fn(),
  reactivateWalk: vi.fn(),
  copyWalk: vi.fn(),
  getWalkPurchases: vi.fn().mockResolvedValue({ capacity: 10, rows: [] }),
  exportWalkParticipants: vi.fn(),
}))
vi.mock('@/app/admin/expeditions/_actions', () => ({
  updateExpedition: updateExpeditionMock,
  publishExpedition: vi.fn(),
  cancelExpedition: vi.fn(),
  deleteExpedition: vi.fn(),
  reactivateExpedition: vi.fn(),
  copyExpedition: vi.fn(),
}))

import { WalkEditForm } from '@/app/admin/walks/[id]/WalkEditForm'
import { ExpeditionEditForm } from '@/app/admin/expeditions/[id]/ExpeditionEditForm'

type WalkProps = ComponentProps<typeof WalkEditForm>
type ExpeditionProps = ComponentProps<typeof ExpeditionEditForm>

const titleField = () => screen.getByLabelText(/Название/) as HTMLInputElement
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
const errorText = () => screen.getByText(/Не заполнены обязательные поля/).textContent ?? ''

beforeEach(() => {
  vi.clearAllMocks()
  window.scrollTo = vi.fn()
  updateWalkFullMock.mockResolvedValue(undefined)
  updateExpeditionMock.mockResolvedValue(undefined)
})

// ─── Walk ─────────────────────────────────────────────────────────────────────

const publishedWalk = {
  id: 'walk-1',
  title: 'Утки на прудах',
  subtitle: 'Прогулка для новичков',
  description: 'Смотрим уток.',
  startsAt: '2026-12-20T09:00',
  endsAt: '2026-12-20T11:00',
  location: 'Царицыно',
  coverPhotoUrl: 'https://example.com/duck.jpg',
  coverPhotoCredit: 'Фото: Иван Иванов',
  coverPhotoAlt: 'Кряква на пруду',
  guideId: 1,
  status: 'ACTIVE',
  reminderDaysBefore: null,
  ticketDateTime: '20 декабря, 9:00–11:00',
  meetingPoint: 'У входа',
  directions: 'От метро 5 минут',
  accompaniment: 'Гид',
  importantInfo: 'Тёплая одежда',
  ticketTypes: [{ name: 'Взрослый', priceKopecks: 150000, capacity: 10, description: null }],
} as unknown as WalkProps['walk']

const renderWalk = () =>
  render(<WalkEditForm walk={publishedWalk} guides={[{ id: 1, name: 'Алексей' }] as WalkProps['guides']} />)

describe('published walk — title is required on save', () => {
  it.each([[''], ['   ']])('title %j: save is blocked and «Название» is named', (value) => {
    renderWalk()
    fireEvent.change(titleField(), { target: { value } })
    save()
    expect(errorText()).toContain('Название')
    expect(updateWalkFullMock).not.toHaveBeenCalled()
  })

  it('a filled title saves', () => {
    renderWalk()
    fireEvent.change(titleField(), { target: { value: 'Утки зимой' } })
    save()
    expect(updateWalkFullMock).toHaveBeenCalled()
  })
})

// ─── Expedition ───────────────────────────────────────────────────────────────

type Day = ExpeditionProps['expedition']['days'][number]

const fullDay = (dayNumber: number): Day => ({
  clientId: `day-${dayNumber}`,
  dayNumber,
  title: `День ${dayNumber}`,
  description: 'Едем смотреть птиц',
  photoUrl: `https://example.com/day${dayNumber}.jpg`,
  photoCredit: 'Фото: Мария',
})

const publishedExpedition = (days: Day[]) => ({
  id: 'exp-1',
  title: 'Байкал',
  description: 'Неделя на Байкале',
  startsAt: '2027-06-01',
  endsAt: '2027-06-02',
  coverPhotoUrl: 'https://example.com/baikal.jpg',
  coverPhotoCredit: null,
  coverPhotoAlt: 'Кряква на пруду',
  galleryItems: [{ url: 'https://example.com/g.jpg', species: 'Нерпа', author: 'Мария' }],
  checklistItems: [{ title: 'Одежда', text: 'Тёплая' }],
  durationDays: 2,
  aboutTitle: 'О поездке',
  aboutText: 'Ищем нерпу',
  difficulty: 2,
  includedItems: ['Проживание'],
  excludedItems: ['Перелёт'],
  ticketTypes: [{ key: 't1', name: 'Стандартный', priceRub: '100000', capacity: '10', description: '' }],
  totalSpots: 10,
  spotsLeft: 10,
  status: 'ACTIVE',
  guideIds: ['1'],
  days,
}) as unknown as ExpeditionProps['expedition']

const renderExpedition = (days: Day[]) => {
  render(<ExpeditionEditForm expedition={publishedExpedition(days)} guides={[{ id: 1, name: 'Алексей' }] as ExpeditionProps['guides']} />)
  // Any edit makes «Сохранить» available.
  fireEvent.change(titleField(), { target: { value: 'Байкал летом' } })
}

describe('published expedition — every programme day is required on save', () => {
  it('all days filled: saves', () => {
    renderExpedition([fullDay(1), fullDay(2)])
    save()
    expect(updateExpeditionMock).toHaveBeenCalled()
  })

  it.each([
    ['title', { title: '  ' }, 'Название каждого дня программы'],
    ['description', { description: '' }, 'Описание каждого дня программы'],
    ['photo', { photoUrl: '', photoCredit: '' }, 'Фото каждого дня программы'],
    ['photo caption', { photoCredit: ' ' }, 'Подпись к фото для всех фотографий в программе'],
  ])('day 2 without a %s: save is blocked and the field is named', (_label, patch, message) => {
    renderExpedition([fullDay(1), { ...fullDay(2), ...patch }])
    save()
    expect(errorText()).toContain(message)
    expect(updateExpeditionMock).not.toHaveBeenCalled()
  })

  it('an empty title is blocked too', () => {
    renderExpedition([fullDay(1), fullDay(2)])
    fireEvent.change(titleField(), { target: { value: '' } })
    save()
    expect(screen.getByText(/Название обязательно/)).toBeInTheDocument()
    expect(updateExpeditionMock).not.toHaveBeenCalled()
  })
})
