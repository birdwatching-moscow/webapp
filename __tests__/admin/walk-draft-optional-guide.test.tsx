import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import type { ComponentProps } from 'react'

// A walk draft can be created and saved without a guide; publishing still requires one.

const { searchParamsGet, createWalkFullMock, updateWalkFullMock } = vi.hoisted(() => ({
  searchParamsGet: vi.fn<(key: string) => string | null>(),
  createWalkFullMock: vi.fn(),
  updateWalkFullMock: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => ({ get: searchParamsGet }),
}))
vi.mock('@/app/admin/walks/_actions', () => ({
  updateWalkFull: updateWalkFullMock,
  createWalkFull: createWalkFullMock,
  publishWalk: vi.fn(),
  cancelWalk: vi.fn(),
  deleteWalk: vi.fn(),
  reactivateWalk: vi.fn(),
  copyWalk: vi.fn(),
  getWalkTickets: vi.fn().mockResolvedValue([]),
  exportWalkParticipants: vi.fn(),
}))

import { WalkEditForm } from '@/app/admin/walks/[id]/WalkEditForm'
import { WalkNewForm } from '@/app/admin/walks/new/WalkNewForm'

type Props = ComponentProps<typeof WalkEditForm>

const GUIDES = [{ id: 1, name: 'Алексей' }, { id: 2, name: 'Мария' }] as Props['guides']

/** Everything for publishing is filled except the guide. */
const draftWithoutGuide = () => ({
  id: 'walk-9',
  title: 'Утки',
  subtitle: 'Для новичков',
  description: 'Смотрим уток.',
  startsAt: '2030-06-01T09:00',
  endsAt: '2030-06-01T11:00',
  location: 'Царицыно',
  coverPhotoUrl: 'https://example.com/duck.jpg',
  coverPhotoCredit: 'Фото: Иван',
  guideId: null,
  status: 'DRAFT',
  reminderDaysBefore: null,
  ticketDateTime: '1 июня, 9:00–11:00',
  meetingPoint: 'У входа',
  directions: 'От метро',
  accompaniment: 'Гид',
  importantInfo: 'Тёплая одежда',
  ticketTypes: [{ name: 'Взрослый', priceKopecks: 150000, capacity: 10, description: null }],
}) as unknown as Props['walk']

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

beforeEach(() => {
  vi.clearAllMocks()
  searchParamsGet.mockReturnValue(null)
  window.scrollTo = vi.fn()
})

describe('new walk form — guide is optional', () => {
  const fillTitleAndDate = () => {
    const { container } = render(<WalkNewForm guides={GUIDES} />)
    fireEvent.change(screen.getByLabelText(/Название/), { target: { value: 'Утки' } })
    fireEvent.change(container.querySelector('input[type="datetime-local"]') as HTMLInputElement, { target: { value: '2030-06-01T09:00' } })
  }

  it('«Создать черновик» is enabled with only title and start date', () => {
    fillTitleAndDate()
    expect(screen.getByRole('button', { name: 'Создать черновик' })).toBeEnabled()
  })

  it('the guide field is not marked required', () => {
    render(<WalkNewForm guides={GUIDES} />)
    expect(screen.getByRole('combobox', { name: 'Гид' })).not.toBeRequired()
  })

  it('creates the draft with guideId null when no guide is chosen', async () => {
    createWalkFullMock.mockResolvedValue({ ok: true, id: 'walk-9' })
    fillTitleAndDate()
    click('Создать черновик')
    await waitFor(() => expect(createWalkFullMock).toHaveBeenCalled())
    expect(createWalkFullMock.mock.calls[0][0]).toMatchObject({ guideId: null })
    expect(screen.queryByText('Выберите гида', { selector: '[role="alert"], div' })).toBeNull()
  })

  it('sends the chosen guide when one is picked', async () => {
    createWalkFullMock.mockResolvedValue({ ok: true, id: 'walk-9' })
    fillTitleAndDate()
    fireEvent.change(screen.getByRole('combobox', { name: 'Гид' }), { target: { value: '2' } })
    click('Создать черновик')
    await waitFor(() => expect(createWalkFullMock).toHaveBeenCalled())
    expect(createWalkFullMock.mock.calls[0][0]).toMatchObject({ guideId: 2 })
  })
})

describe('walk edit form — draft without a guide', () => {
  it('the guide select shows the «Выберите гида» placeholder', () => {
    render(<WalkEditForm walk={draftWithoutGuide()} guides={GUIDES} />)
    expect(screen.getByRole('combobox', { name: 'Гид' })).toHaveValue('')
  })

  it('«Опубликовать» is disabled until a guide is chosen', () => {
    render(<WalkEditForm walk={draftWithoutGuide()} guides={GUIDES} />)
    expect(screen.getByRole('button', { name: 'Опубликовать' })).toBeDisabled()
  })

  it('the «draft created» banner lists «Гид» as missing', () => {
    searchParamsGet.mockImplementation((key: string) => (key === 'created' ? '1' : null))
    render(<WalkEditForm walk={draftWithoutGuide()} guides={GUIDES} />)
    expect(screen.getByRole('status', { name: 'Черновик создан' })).toHaveTextContent('Чтобы опубликовать, заполните: Гид')
  })

  it('saving the draft without a guide sends guideId null', async () => {
    updateWalkFullMock.mockResolvedValue({ ok: true })
    render(<WalkEditForm walk={draftWithoutGuide()} guides={GUIDES} />)
    fireEvent.change(screen.getByLabelText(/Название/), { target: { value: 'Утки зимой' } })
    click('Сохранить')
    await waitFor(() => expect(updateWalkFullMock).toHaveBeenCalled())
    expect(updateWalkFullMock.mock.calls[0][1]).toMatchObject({ guideId: null })
  })
})
