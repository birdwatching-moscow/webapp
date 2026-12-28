import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import type { ComponentProps } from 'react'

// seo-part-9, SC9a: walks have no «Локация» field; the date section is «Дата».

const { updateWalkFullMock, createWalkFullMock } = vi.hoisted(() => ({
  updateWalkFullMock: vi.fn(),
  createWalkFullMock: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => ({ get: () => null }),
}))
vi.mock('@/app/admin/walks/_actions', () => ({
  updateWalkFull: updateWalkFullMock,
  createWalkFull: createWalkFullMock,
  publishWalk: vi.fn(),
  cancelWalk: vi.fn(),
  deleteWalk: vi.fn(),
  reactivateWalk: vi.fn(),
  copyWalk: vi.fn(),
  getWalkPurchases: vi.fn().mockResolvedValue({ capacity: 10, rows: [] }),
  getWalkTickets: vi.fn().mockResolvedValue([]),
  exportWalkParticipants: vi.fn(),
}))

import { WalkEditForm } from '@/app/admin/walks/[id]/WalkEditForm'
import { WalkNewForm } from '@/app/admin/walks/new/WalkNewForm'
import { WalkSectionDateTime } from '@/app/admin/walks/_sections/WalkSectionDateTime'

type WalkProps = ComponentProps<typeof WalkEditForm>

const GUIDES = [{ id: 1, name: 'Алексей' }] as WalkProps['guides']

/** A published walk with every required field filled, as stored before «Локация» was removed. */
const publishedWalk = {
  id: 'walk-1',
  title: 'Утки на прудах',
  subtitle: 'Прогулка для новичков',
  description: 'Смотрим уток.',
  startsAt: '2030-06-01T09:00',
  endsAt: '2030-06-01T11:00',
  coverPhotoUrl: 'https://example.com/duck.jpg',
  coverPhotoCredit: 'Фото: Иван Иванов',
  coverPhotoAlt: 'Кряква на пруду',
  guideId: 1,
  status: 'ACTIVE',
  reminderDaysBefore: null,
  ticketDateTime: '1 июня, 9:00–11:00',
  meetingPoint: 'У входа',
  directions: 'От метро 5 минут',
  accompaniment: 'Гид',
  importantInfo: 'Тёплая одежда',
  ticketTypes: [{ name: 'Взрослый', priceKopecks: 150000, capacity: 10, description: null }],
} as unknown as WalkProps['walk']

beforeEach(() => {
  vi.clearAllMocks()
  window.scrollTo = vi.fn()
  updateWalkFullMock.mockResolvedValue(undefined)
})

describe('walk forms — no «Локация» field', () => {
  it('the new walk form has no «Локация» field', () => {
    render(<WalkNewForm guides={GUIDES} />)
    expect(screen.queryByLabelText(/Локация/)).toBeNull()
  })

  it('the edit form has no «Локация» field', () => {
    render(<WalkEditForm walk={publishedWalk} guides={GUIDES} />)
    expect(screen.queryByLabelText(/Локация/)).toBeNull()
  })

  it('a published walk with no location saves, and «Локация» is not sent', () => {
    render(<WalkEditForm walk={publishedWalk} guides={GUIDES} />)
    // «Сохранить» only acts once the form has a change
    fireEvent.change(screen.getByLabelText(/Название/), { target: { value: 'Утки зимой' } })
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
    expect(screen.queryByText(/Не заполнены обязательные поля/)).toBeNull()
    expect(updateWalkFullMock).toHaveBeenCalledTimes(1)
    expect(updateWalkFullMock.mock.calls[0][1]).not.toHaveProperty('location')
  })
})

describe('date section heading', () => {
  const noop = () => {}

  it('is «Дата» for walks', () => {
    render(<WalkSectionDateTime startsAt="" endsAt="" onStartsAt={noop} onEndsAt={noop} />)
    expect(screen.getByRole('heading', { level: 2, name: 'Дата' })).toBeInTheDocument()
    expect(screen.queryByText('Дата и место')).toBeNull()
  })

  it('stays «Даты» for date-only forms', () => {
    render(<WalkSectionDateTime startsAt="" endsAt="" onStartsAt={noop} onEndsAt={noop} dateOnly />)
    expect(screen.getByRole('heading', { level: 2, name: 'Даты' })).toBeInTheDocument()
  })

  it('the walk forms show «Дата», not «Дата и место»', () => {
    render(<WalkNewForm guides={GUIDES} />)
    expect(screen.getByRole('heading', { level: 2, name: 'Дата' })).toBeInTheDocument()
    expect(screen.queryByText('Дата и место')).toBeNull()
  })
})
