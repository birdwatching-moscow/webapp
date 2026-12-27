import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import type { ComponentProps } from 'react'

// «Что на фото» describes the cover for screen readers and search engines.
// It is required for an ACTIVE event's save and before a DRAFT can be published;
// new events (drafts) may leave it empty.

const { updateWalkFullMock, updateExpeditionMock, createWalkFullMock, createExpeditionMock } = vi.hoisted(() => ({
  updateWalkFullMock: vi.fn(),
  updateExpeditionMock: vi.fn(),
  createWalkFullMock: vi.fn(),
  createExpeditionMock: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => ({ get: () => null }),
}))
vi.mock('@/app/admin/walks/_actions', () => ({
  createWalkFull: createWalkFullMock,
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
  createExpedition: createExpeditionMock,
  updateExpedition: updateExpeditionMock,
  publishExpedition: vi.fn(),
  cancelExpedition: vi.fn(),
  deleteExpedition: vi.fn(),
  reactivateExpedition: vi.fn(),
  copyExpedition: vi.fn(),
}))

import { WalkEditForm } from '@/app/admin/walks/[id]/WalkEditForm'
import { WalkNewForm } from '@/app/admin/walks/new/WalkNewForm'
import { ExpeditionEditForm } from '@/app/admin/expeditions/[id]/ExpeditionEditForm'
import { ExpeditionNewForm } from '@/app/admin/expeditions/new/ExpeditionNewForm'

type WalkProps = ComponentProps<typeof WalkEditForm>
type ExpeditionProps = ComponentProps<typeof ExpeditionEditForm>
type Status = 'ACTIVE' | 'DRAFT'

const ALT = 'Кряква плывёт по пруду'
const ALT_ERROR = 'Что на фото'

const walk = (status: Status, coverPhotoAlt: string | null): WalkProps['walk'] => ({
  id: 'walk-1',
  title: 'Утки на прудах',
  subtitle: 'Прогулка для новичков',
  description: 'Смотрим уток.',
  startsAt: '2099-12-20T09:00',
  endsAt: '2099-12-20T11:00',
  location: 'Царицыно',
  coverPhotoUrl: 'https://example.com/duck.jpg',
  coverPhotoCredit: 'Фото: Иван Иванов',
  coverPhotoAlt,
  guideId: 1,
  status,
  reminderDaysBefore: null,
  ticketDateTime: '20 декабря, 9:00–11:00',
  meetingPoint: 'У входа',
  directions: 'От метро 5 минут',
  accompaniment: 'Гид',
  importantInfo: 'Тёплая одежда',
  ticketTypes: [{ name: 'Взрослый', priceKopecks: 150000, capacity: 10, description: null }],
} as unknown as WalkProps['walk'])

const day = (n: number) => ({
  clientId: `day-${n}`,
  dayNumber: n,
  title: `День ${n}`,
  description: 'Едем смотреть птиц',
  photoUrl: `https://example.com/day${n}.jpg`,
  photoCredit: 'Фото: Мария',
})

const expedition = (status: Status, coverPhotoAlt: string | null) => ({
  id: 'exp-1',
  title: 'Байкал',
  description: 'Неделя на Байкале',
  startsAt: '2099-06-01',
  endsAt: '2099-06-02',
  coverPhotoUrl: 'https://example.com/baikal.jpg',
  coverPhotoCredit: 'Фото',
  coverPhotoAlt,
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
  status,
  guideIds: ['1'],
  days: [day(1), day(2)],
}) as unknown as ExpeditionProps['expedition']

const WALK_GUIDES = [{ id: 1, name: 'Алексей' }] as WalkProps['guides']
const EXPEDITION_GUIDES = [{ id: 1, name: 'Гид' }] as unknown as ExpeditionProps['guides']

const FORMS = {
  walk: {
    render: (status: Status, alt: string | null) =>
      render(<WalkEditForm walk={walk(status, alt)} guides={WALK_GUIDES} />),
    saved: () => updateWalkFullMock.mock.calls[0][1] as { coverPhotoAlt?: string | null },
    saveMock: updateWalkFullMock,
  },
  expedition: {
    render: (status: Status, alt: string | null) =>
      render(<ExpeditionEditForm expedition={expedition(status, alt)} guides={EXPEDITION_GUIDES} />),
    saved: () => updateExpeditionMock.mock.calls[0][1] as { coverPhotoAlt?: string | null },
    saveMock: updateExpeditionMock,
  },
}

const altField = () => screen.getByLabelText('Что на фото') as HTMLInputElement
const altLabel = () => screen.getByText('Что на фото', { selector: 'label' })
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
const publishButton = () => screen.getByRole('button', { name: 'Опубликовать' })

beforeEach(() => {
  vi.clearAllMocks()
  window.scrollTo = vi.fn()
  updateWalkFullMock.mockResolvedValue(undefined)
  updateExpeditionMock.mockResolvedValue(undefined)
  createWalkFullMock.mockResolvedValue({ ok: true, id: 'walk-9' })
  createExpeditionMock.mockResolvedValue({ ok: true, id: 'exp-9' })
})

describe.each(Object.entries(FORMS))('%s edit form — «Что на фото»', (_name, form) => {
  it('shows the stored value', () => {
    form.render('ACTIVE', ALT)
    expect(altField().value).toBe(ALT)
  })

  it('shows an empty field for a legacy row without a value', () => {
    form.render('ACTIVE', null)
    expect(altField().value).toBe('')
  })

  it('limits the input to 300 characters', () => {
    form.render('ACTIVE', ALT)
    expect(altField()).toHaveAttribute('maxLength', '300')
  })

  it('is marked required on an active event', () => {
    form.render('ACTIVE', ALT)
    expect(altField()).toBeRequired()
    expect(altLabel().className).toMatch(/required/)
  })

  it('saves the trimmed value', () => {
    form.render('ACTIVE', ALT)
    fireEvent.change(altField(), { target: { value: '  Зимородок на ветке ' } })
    save()
    expect(form.saveMock).toHaveBeenCalledTimes(1)
    expect(form.saved().coverPhotoAlt).toBe('Зимородок на ветке')
  })

  it.each([[''], ['   ']])('active event: %j blocks the save and names the field', (value) => {
    form.render('ACTIVE', ALT)
    fireEvent.change(altField(), { target: { value } })
    save()
    expect(screen.getByText(/Не заполнены обязательные поля/).textContent).toContain(ALT_ERROR)
    expect(form.saveMock).not.toHaveBeenCalled()
  })

  it('draft without a value: «Опубликовать» is disabled', () => {
    form.render('DRAFT', null)
    expect(publishButton()).toBeDisabled()
  })

  it('draft with a value: «Опубликовать» is enabled', () => {
    form.render('DRAFT', ALT)
    expect(publishButton()).toBeEnabled()
  })
})

describe('new forms — «Что на фото» is optional', () => {
  it('walk: the field is there and not required', () => {
    render(<WalkNewForm guides={WALK_GUIDES} />)
    expect(altField()).not.toBeRequired()
    expect(altField()).toHaveAttribute('maxLength', '300')
  })

  it('expedition: the field is there and not required', () => {
    render(<ExpeditionNewForm guides={EXPEDITION_GUIDES} />)
    expect(altField()).not.toBeRequired()
    expect(altField()).toHaveAttribute('maxLength', '300')
  })

  it('walk: creating a draft sends the trimmed value', () => {
    const { container } = render(<WalkNewForm guides={WALK_GUIDES} />)
    fireEvent.change(screen.getByLabelText(/Название/), { target: { value: 'Утки' } })
    fireEvent.change(container.querySelector('input[type="datetime-local"]') as HTMLInputElement, { target: { value: '2030-06-01T09:00' } })
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '1' } })
    fireEvent.change(altField(), { target: { value: ' Кряква на пруду ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Создать черновик' }))
    expect(createWalkFullMock).toHaveBeenCalledWith(expect.objectContaining({ coverPhotoAlt: 'Кряква на пруду' }))
  })

  it('expedition: creating a draft sends the trimmed value', () => {
    const { container } = render(<ExpeditionNewForm guides={EXPEDITION_GUIDES} />)
    fireEvent.change(screen.getByLabelText(/Название/), { target: { value: 'Байкал' } })
    const startsAt = container.querySelector('input[type="datetime-local"], input[type="date"]') as HTMLInputElement
    fireEvent.change(startsAt, { target: { value: startsAt.type === 'date' ? '2030-06-01' : '2030-06-01T09:00' } })
    fireEvent.change(altField(), { target: { value: ' Нерпа на камне ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Создать черновик' }))
    expect(createExpeditionMock).toHaveBeenCalledWith(expect.objectContaining({ coverPhotoAlt: 'Нерпа на камне' }))
  })
})
