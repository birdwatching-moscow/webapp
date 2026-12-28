import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import type { ComponentProps } from 'react'

// The walk and expedition actions return { ok: false, error } for expected failures, because
// Next.js replaces thrown messages with a generic one in production. The forms show that error
// and stay on the page; an unexpected throw shows a Russian fallback, never the raw message.

const { pushMock, refreshMock, walkActions, expeditionActions } = vi.hoisted(() => ({
  pushMock: vi.fn(),
  refreshMock: vi.fn(),
  walkActions: {
    updateWalkFull: vi.fn(),
    createWalkFull: vi.fn(),
    publishWalk: vi.fn(),
    cancelWalk: vi.fn(),
    deleteWalk: vi.fn(),
    reactivateWalk: vi.fn(),
    copyWalk: vi.fn(),
    getWalkPurchases: vi.fn(),
    exportWalkParticipants: vi.fn(),
  },
  expeditionActions: {
    updateExpedition: vi.fn(),
    publishExpedition: vi.fn(),
    cancelExpedition: vi.fn(),
    deleteExpedition: vi.fn(),
    reactivateExpedition: vi.fn(),
    copyExpedition: vi.fn(),
    createExpedition: vi.fn(),
  },
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock, refresh: refreshMock }),
  useSearchParams: () => ({ get: () => null }),
}))
vi.mock('@/app/admin/walks/_actions', () => walkActions)
vi.mock('@/app/admin/expeditions/_actions', () => expeditionActions)

import { UnrecognizedActionError } from 'next/dist/client/components/unrecognized-action-error'
import { STALE_PAGE_MESSAGE } from '@/utils/actionErrorMessage'
import { WalkEditForm } from '@/app/admin/walks/[id]/WalkEditForm'
import { WalkNewForm } from '@/app/admin/walks/new/WalkNewForm'
import { ExpeditionEditForm } from '@/app/admin/expeditions/[id]/ExpeditionEditForm'
import { ExpeditionNewForm } from '@/app/admin/expeditions/new/ExpeditionNewForm'
import { CopyWalkButton } from '@/app/admin/walks/[id]/CopyWalkButton'
import { CopyExpeditionButton } from '@/app/admin/expeditions/[id]/CopyExpeditionButton'

type WalkProps = ComponentProps<typeof WalkEditForm>
type ExpeditionProps = ComponentProps<typeof ExpeditionEditForm>

const GUIDES = [{ id: 1, name: 'Алексей' }] as WalkProps['guides']
const SERVER_RENDER_ERROR = 'An error occurred in the Server Components render. The specific message is omitted in production builds.'

const walk = (status: string) => ({
  id: 'walk-1',
  title: 'Утки на прудах',
  subtitle: 'Прогулка для новичков',
  description: 'Смотрим уток.',
  startsAt: '2030-06-01T09:00',
  endsAt: '2030-06-01T11:00',
  location: 'Царицыно',
  coverPhotoUrl: 'https://example.com/duck.jpg',
  coverPhotoCredit: 'Фото: Иван Иванов',
  coverPhotoAlt: 'Кряква на пруду',
  guideId: 1,
  status,
  reminderDaysBefore: null,
  ticketDateTime: '1 июня, 9:00–11:00',
  meetingPoint: 'У входа',
  directions: 'От метро 5 минут',
  accompaniment: 'Гид',
  importantInfo: 'Тёплая одежда',
  ticketTypes: [{ name: 'Взрослый', priceKopecks: 150000, capacity: 10, description: null }],
}) as unknown as WalkProps['walk']

const renderWalk = (status: string) => render(<WalkEditForm walk={walk(status)} guides={GUIDES} />)
const editTitle = () => fireEvent.change(screen.getByLabelText(/Название/), { target: { value: 'Утки зимой' } })
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

beforeEach(() => {
  vi.clearAllMocks()
  window.scrollTo = vi.fn()
})

describe('walk edit form — save', () => {
  it('a failed result shows its error and stays on the page', async () => {
    walkActions.updateWalkFull.mockResolvedValue({ ok: false, error: 'Мест всего (8) меньше, чем уже продано билетов (10)' })
    renderWalk('ACTIVE')
    editTitle()
    click('Сохранить')
    expect(await screen.findByText('Мест всего (8) меньше, чем уже продано билетов (10)')).toBeInTheDocument()
    expect(pushMock).not.toHaveBeenCalled()
  })

  it('a successful result goes back to the list', async () => {
    walkActions.updateWalkFull.mockResolvedValue({ ok: true })
    renderWalk('ACTIVE')
    editTitle()
    click('Сохранить')
    await waitFor(() => expect(pushMock).toHaveBeenCalled())
  })

  it('an unexpected error shows a Russian fallback, not the raw message', async () => {
    walkActions.updateWalkFull.mockRejectedValue(new Error(SERVER_RENDER_ERROR))
    renderWalk('ACTIVE')
    editTitle()
    click('Сохранить')
    expect(await screen.findByText('Ошибка при сохранении')).toBeInTheDocument()
    expect(screen.queryByText(SERVER_RENDER_ERROR)).toBeNull()
  })
})

describe('walk edit form — publish, delete, cancel', () => {
  it('a failed publish shows its error', async () => {
    walkActions.publishWalk.mockResolvedValue({ ok: false, error: 'Прогулка уже опубликована' })
    renderWalk('DRAFT')
    click('Опубликовать')
    expect(await screen.findByText('Прогулка не опубликована: Прогулка уже опубликована')).toBeInTheDocument()
  })

  it('a failed delete shows its error and stays on the page', async () => {
    walkActions.deleteWalk.mockResolvedValue({ ok: false, error: 'Нельзя удалить прогулку с проданными билетами.' })
    renderWalk('DRAFT')
    click('Удалить черновик')
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Удалить' }))
    expect(await screen.findByText('Нельзя удалить прогулку с проданными билетами.')).toBeInTheDocument()
    expect(pushMock).not.toHaveBeenCalled()
  })

  it('a failed cancel shows its error and stays on the page', async () => {
    walkActions.cancelWalk.mockResolvedValue({ ok: false, error: 'Нельзя отменить: прогулка не активна' })
    renderWalk('ACTIVE')
    click('Отменить прогулку')
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Отменить прогулку' }))
    expect(await screen.findByText('Нельзя отменить: прогулка не активна')).toBeInTheDocument()
    expect(pushMock).not.toHaveBeenCalled()
  })
})

describe('new walk form', () => {
  const fillAndCreate = () => {
    const { container } = render(<WalkNewForm guides={GUIDES} />)
    fireEvent.change(screen.getByLabelText(/Название/), { target: { value: 'Утки' } })
    fireEvent.change(container.querySelector('input[type="datetime-local"]') as HTMLInputElement, { target: { value: '2030-06-01T09:00' } })
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '1' } })
    click('Создать черновик')
  }

  it('opens the new walk by the id in the result', async () => {
    walkActions.createWalkFull.mockResolvedValue({ ok: true, id: 'walk-9' })
    fillAndCreate()
    await waitFor(() => expect(pushMock).toHaveBeenCalledWith('/admin/walks/walk-9?created=1'))
  })

  it('a failed result shows its error', async () => {
    walkActions.createWalkFull.mockResolvedValue({ ok: false, error: 'Недостаточно прав' })
    fillAndCreate()
    expect(await screen.findByText('Недостаточно прав')).toBeInTheDocument()
    expect(pushMock).not.toHaveBeenCalled()
  })
})

// A tab opened before a deploy calls Server Action IDs the new build no longer has.
describe('walk forms — page from an older deploy', () => {
  const staleError = () => new UnrecognizedActionError('Server Action "abc" was not found on the server.')

  it('new walk form: creating tells the admin to reload the page', async () => {
    walkActions.createWalkFull.mockRejectedValue(staleError())
    const { container } = render(<WalkNewForm guides={GUIDES} />)
    fireEvent.change(screen.getByLabelText(/Название/), { target: { value: 'Утки' } })
    fireEvent.change(container.querySelector('input[type="datetime-local"]') as HTMLInputElement, { target: { value: '2030-06-01T09:00' } })
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '1' } })
    click('Создать черновик')
    expect(await screen.findByText(STALE_PAGE_MESSAGE)).toBeInTheDocument()
    expect(pushMock).not.toHaveBeenCalled()
  })

  it('edit form: saving tells the admin to reload the page', async () => {
    walkActions.updateWalkFull.mockRejectedValue(staleError())
    renderWalk('ACTIVE')
    editTitle()
    click('Сохранить')
    expect(await screen.findByText(STALE_PAGE_MESSAGE)).toBeInTheDocument()
    expect(pushMock).not.toHaveBeenCalled()
  })

  it('edit form: publishing tells the admin to reload the page', async () => {
    walkActions.publishWalk.mockRejectedValue(staleError())
    renderWalk('DRAFT')
    click('Опубликовать')
    expect(await screen.findByText(STALE_PAGE_MESSAGE)).toBeInTheDocument()
  })

  it('edit form: deleting tells the admin to reload the page', async () => {
    walkActions.deleteWalk.mockRejectedValue(staleError())
    renderWalk('DRAFT')
    click('Удалить черновик')
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Удалить' }))
    expect(await screen.findByText(STALE_PAGE_MESSAGE)).toBeInTheDocument()
    expect(pushMock).not.toHaveBeenCalled()
  })

  it('new walk form: other unexpected errors keep the generic message', async () => {
    walkActions.createWalkFull.mockRejectedValue(new Error(SERVER_RENDER_ERROR))
    const { container } = render(<WalkNewForm guides={GUIDES} />)
    fireEvent.change(screen.getByLabelText(/Название/), { target: { value: 'Утки' } })
    fireEvent.change(container.querySelector('input[type="datetime-local"]') as HTMLInputElement, { target: { value: '2030-06-01T09:00' } })
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '1' } })
    click('Создать черновик')
    expect(await screen.findByText('Ошибка при создании')).toBeInTheDocument()
    expect(screen.queryByText(STALE_PAGE_MESSAGE)).toBeNull()
  })
})

describe('expedition edit form — save', () => {
  const expedition = {
    id: 'exp-1',
    title: 'Байкал',
    description: 'Неделя на Байкале',
    startsAt: '2030-06-01',
    endsAt: '2030-06-02',
    coverPhotoUrl: 'https://example.com/baikal.jpg',
    coverPhotoCredit: null,
    coverPhotoAlt: 'Кряква на пруду',
    galleryItems: [],
    checklistItems: [],
    durationDays: 2,
    aboutTitle: null,
    aboutText: null,
    difficulty: null,
    includedItems: [],
    excludedItems: [],
    ticketTypes: [{ key: 't1', name: 'Стандартный', priceRub: '1000', capacity: '10', description: '' }],
    totalSpots: 10,
    spotsLeft: 10,
    status: 'DRAFT',
    guideIds: ['1'],
    days: [],
  } as unknown as ExpeditionProps['expedition']

  it('a failed result shows its error and stays on the page', async () => {
    expeditionActions.updateExpedition.mockResolvedValue({ ok: false, error: 'Галерея: не более 3 изображений.' })
    render(<ExpeditionEditForm expedition={expedition} guides={GUIDES as ExpeditionProps['guides']} />)
    editTitle()
    click('Сохранить')
    expect(await screen.findByText('Галерея: не более 3 изображений.')).toBeInTheDocument()
    expect(pushMock).not.toHaveBeenCalled()
  })

  // A tab opened before a deploy calls Server Action IDs the new build no longer has.
  const staleError = () => new UnrecognizedActionError('Server Action "abc" was not found on the server.')

  it('page from an older deploy: saving tells the admin to reload the page', async () => {
    expeditionActions.updateExpedition.mockRejectedValue(staleError())
    render(<ExpeditionEditForm expedition={expedition} guides={GUIDES as ExpeditionProps['guides']} />)
    editTitle()
    click('Сохранить')
    expect(await screen.findByText(STALE_PAGE_MESSAGE)).toBeInTheDocument()
    expect(pushMock).not.toHaveBeenCalled()
  })

  it('page from an older deploy: deleting tells the admin to reload the page', async () => {
    expeditionActions.deleteExpedition.mockRejectedValue(staleError())
    render(<ExpeditionEditForm expedition={expedition} guides={GUIDES as ExpeditionProps['guides']} />)
    click('Удалить черновик')
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Удалить' }))
    expect(await screen.findByText(STALE_PAGE_MESSAGE)).toBeInTheDocument()
    expect(pushMock).not.toHaveBeenCalled()
  })

  // Everything publishing requires, so the «Опубликовать» button is enabled.
  const publishableExpedition = {
    ...expedition,
    durationDays: 2,
    aboutTitle: 'О поездке',
    aboutText: 'Байкал зимой',
    difficulty: 2,
    galleryItems: [{ url: 'https://example.com/nerpa.jpg', species: 'Нерпа', author: 'Мария' }],
    checklistItems: [{ title: 'Одежда', text: 'Тёплая' }],
    includedItems: ['Проживание'],
    excludedItems: ['Перелёт'],
    days: [
      { clientId: 'd1', dayNumber: 1, title: 'Приезд', description: 'Заселение', photoUrl: 'https://example.com/d1.jpg', photoCredit: 'Фото: Иван' },
      { clientId: 'd2', dayNumber: 2, title: 'Отъезд', description: 'Домой', photoUrl: 'https://example.com/d2.jpg', photoCredit: 'Фото: Иван' },
    ],
  } as unknown as ExpeditionProps['expedition']

  it('page from an older deploy: publishing tells the admin to reload the page', async () => {
    expeditionActions.publishExpedition.mockRejectedValue(staleError())
    render(<ExpeditionEditForm expedition={publishableExpedition} guides={GUIDES as ExpeditionProps['guides']} />)
    click('Опубликовать')
    expect(await screen.findByText(STALE_PAGE_MESSAGE)).toBeInTheDocument()
  })

  it('page from an older deploy: cancelling tells the admin to reload the page', async () => {
    expeditionActions.cancelExpedition.mockRejectedValue(staleError())
    const active = { ...expedition, status: 'ACTIVE' } as unknown as ExpeditionProps['expedition']
    render(<ExpeditionEditForm expedition={active} guides={GUIDES as ExpeditionProps['guides']} />)
    click('Отменить экспедицию')
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Отменить экспедицию' }))
    expect(await screen.findByText(STALE_PAGE_MESSAGE)).toBeInTheDocument()
    expect(pushMock).not.toHaveBeenCalled()
  })

  it('page from an older deploy: reactivating tells the admin to reload the page', async () => {
    expeditionActions.reactivateExpedition.mockRejectedValue(staleError())
    const cancelled = { ...expedition, status: 'CANCELLED' } as unknown as ExpeditionProps['expedition']
    render(<ExpeditionEditForm expedition={cancelled} guides={GUIDES as ExpeditionProps['guides']} />)
    click('Вернуть в активные')
    expect(await screen.findByText(STALE_PAGE_MESSAGE)).toBeInTheDocument()
  })

  it('page from an older deploy: creating tells the admin to reload the page', async () => {
    expeditionActions.createExpedition.mockRejectedValue(staleError())
    const { container } = render(<ExpeditionNewForm guides={GUIDES as ExpeditionProps['guides']} />)
    fireEvent.change(screen.getByLabelText(/Название/), { target: { value: 'Байкал' } })
    const startsAt = container.querySelector('input[type="datetime-local"], input[type="date"]') as HTMLInputElement
    fireEvent.change(startsAt, { target: { value: startsAt.type === 'date' ? '2030-06-01' : '2030-06-01T09:00' } })
    click('Создать черновик')
    expect(await screen.findByText(STALE_PAGE_MESSAGE)).toBeInTheDocument()
    expect(pushMock).not.toHaveBeenCalled()
  })

  it('new expedition form: other unexpected errors keep the generic message', async () => {
    expeditionActions.createExpedition.mockRejectedValue(new Error(SERVER_RENDER_ERROR))
    const { container } = render(<ExpeditionNewForm guides={GUIDES as ExpeditionProps['guides']} />)
    fireEvent.change(screen.getByLabelText(/Название/), { target: { value: 'Байкал' } })
    const startsAt = container.querySelector('input[type="datetime-local"], input[type="date"]') as HTMLInputElement
    fireEvent.change(startsAt, { target: { value: startsAt.type === 'date' ? '2030-06-01' : '2030-06-01T09:00' } })
    click('Создать черновик')
    expect(await screen.findByText('Ошибка при создании')).toBeInTheDocument()
    expect(screen.queryByText(STALE_PAGE_MESSAGE)).toBeNull()
  })
})

describe('copy buttons — page from an older deploy', () => {
  const staleError = () => new UnrecognizedActionError('Server Action "abc" was not found on the server.')

  it('copy walk tells the admin to reload the page', async () => {
    walkActions.copyWalk.mockRejectedValue(staleError())
    const onError = vi.fn()
    render(<CopyWalkButton walkId="walk-1" onError={onError} onSuccess={vi.fn()} />)
    click('Копировать')
    await waitFor(() => expect(onError).toHaveBeenCalledWith(STALE_PAGE_MESSAGE))
  })

  it('copy walk keeps the generic message for other errors', async () => {
    walkActions.copyWalk.mockRejectedValue(new Error(SERVER_RENDER_ERROR))
    const onError = vi.fn()
    render(<CopyWalkButton walkId="walk-1" onError={onError} onSuccess={vi.fn()} />)
    click('Копировать')
    await waitFor(() => expect(onError).toHaveBeenCalledWith('Ошибка при копировании'))
  })

  it('copy expedition tells the admin to reload the page', async () => {
    expeditionActions.copyExpedition.mockRejectedValue(staleError())
    const onError = vi.fn()
    render(<CopyExpeditionButton expeditionId="exp-1" onError={onError} onSuccess={vi.fn()} />)
    click('Копировать')
    await waitFor(() => expect(onError).toHaveBeenCalledWith(STALE_PAGE_MESSAGE))
  })
})
