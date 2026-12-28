import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import type { ComponentProps } from 'react'

// A published walk always has a photo caption: it can't be published, or saved
// while ACTIVE, with an empty «Подпись к фото».

const { updateWalkFullMock, publishWalkMock } = vi.hoisted(() => ({
  updateWalkFullMock: vi.fn(),
  publishWalkMock: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => ({ get: () => null }),
}))
vi.mock('@/app/admin/walks/_actions', () => ({
  updateWalkFull: updateWalkFullMock,
  publishWalk: publishWalkMock,
  cancelWalk: vi.fn(),
  deleteWalk: vi.fn(),
  reactivateWalk: vi.fn(),
  copyWalk: vi.fn(),
  getWalkPurchases: vi.fn().mockResolvedValue({ capacity: 10, rows: [] }),
  exportWalkParticipants: vi.fn(),
}))

import { WalkEditForm } from '@/app/admin/walks/[id]/WalkEditForm'

type Props = ComponentProps<typeof WalkEditForm>

const GUIDES = [{ id: 1, name: 'Алексей' }] as Props['guides']

/** Every field publishing needs, filled — except the caption, which each test sets. */
const fullWalk = (overrides: Partial<Props['walk']>): Props['walk'] => ({
  id: 'walk-1',
  title: 'Утки на прудах',
  subtitle: 'Прогулка для новичков',
  description: 'Смотрим уток.',
  startsAt: '2026-12-20T09:00',
  endsAt: '2026-12-20T11:00',
  location: 'Царицыно',
  coverPhotoUrl: 'https://example.com/duck.jpg',
  coverPhotoCredit: null,
  coverPhotoAlt: 'Кряква на пруду',
  guideId: 1,
  status: 'DRAFT',
  reminderDaysBefore: null,
  ticketDateTime: '20 декабря, 9:00–11:00',
  meetingPoint: 'У входа',
  directions: 'От метро 5 минут',
  accompaniment: 'Гид',
  importantInfo: 'Тёплая одежда',
  ticketTypes: [{ name: 'Взрослый', priceKopecks: 150000, capacity: 10, description: null }],
  ...overrides,
} as Props['walk'])

const renderForm = (walk: Props['walk']) => render(<WalkEditForm walk={walk} guides={GUIDES} />)
const creditField = () => screen.getByLabelText(/Подпись к фото/) as HTMLInputElement
const publishButton = () => screen.getByRole('button', { name: 'Опубликовать' })

beforeEach(() => {
  vi.clearAllMocks()
  window.scrollTo = vi.fn()
  updateWalkFullMock.mockResolvedValue(undefined)
  publishWalkMock.mockResolvedValue(undefined)
})

describe('draft walk — publishing needs a photo caption', () => {
  it.each([[null], ['   ']])('caption %j: «Опубликовать» is disabled', (coverPhotoCredit) => {
    renderForm(fullWalk({ coverPhotoCredit }))
    expect(publishButton()).toBeDisabled()
  })

  it('with a caption, «Опубликовать» is enabled', () => {
    renderForm(fullWalk({ coverPhotoCredit: 'Фото: Иван Иванов' }))
    expect(publishButton()).toBeEnabled()
  })
})

describe('published walk — saving needs a photo caption', () => {
  it('clearing the caption blocks the save and names the field', () => {
    renderForm(fullWalk({ status: 'ACTIVE', coverPhotoCredit: 'Фото: Иван Иванов' }))
    fireEvent.change(creditField(), { target: { value: '   ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
    expect(screen.getByText(/Не заполнены обязательные поля: .*Подпись к фото/)).toBeInTheDocument()
    expect(updateWalkFullMock).not.toHaveBeenCalled()
  })

  it('with a caption, the save goes through', () => {
    renderForm(fullWalk({ status: 'ACTIVE', coverPhotoCredit: 'Фото: Иван Иванов' }))
    fireEvent.change(creditField(), { target: { value: 'Фото: Мария' } })
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
    expect(updateWalkFullMock).toHaveBeenCalledWith('walk-1', expect.objectContaining({ coverPhotoCredit: 'Фото: Мария' }))
  })
})
