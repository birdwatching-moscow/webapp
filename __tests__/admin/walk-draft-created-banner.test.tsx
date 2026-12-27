import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import type { ComponentProps } from 'react'

// After «Создать черновик» the admin lands on the walk's edit page with ?created=1.
// There a banner confirms the draft exists, says it is not on the site, and lists
// the fields still missing before it can be published (updated live while typing).

const { pushMock, searchParamsGet, createWalkFullMock } = vi.hoisted(() => ({
  pushMock: vi.fn(),
  searchParamsGet: vi.fn<(key: string) => string | null>(),
  createWalkFullMock: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock, refresh: vi.fn() }),
  useSearchParams: () => ({ get: searchParamsGet }),
}))
vi.mock('@/app/admin/walks/_actions', () => ({
  updateWalkFull: vi.fn(),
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

const GUIDES = [{ id: 1, name: 'Алексей' }] as Props['guides']

/** A freshly created draft: only title, start date and guide filled. */
const bareDraft = (overrides: Record<string, unknown> = {}) => ({
  id: 'walk-9',
  title: 'Утки',
  subtitle: null,
  description: '',
  startsAt: '2030-06-01T09:00',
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
  ticketTypes: [{ name: 'Стандартный', priceKopecks: null, capacity: 0, description: null }],
  ...overrides,
}) as unknown as Props['walk']

const completeDraft = () => bareDraft({
  subtitle: 'Для новичков',
  description: 'Смотрим уток.',
  endsAt: '2030-06-01T11:00',
  location: 'Царицыно',
  coverPhotoUrl: 'https://example.com/duck.jpg',
  coverPhotoCredit: 'Фото: Иван',
  coverPhotoAlt: 'Кряква на пруду',
  ticketDateTime: '1 июня, 9:00–11:00',
  meetingPoint: 'У входа',
  directions: 'От метро',
  accompaniment: 'Гид',
  importantInfo: 'Тёплая одежда',
  ticketTypes: [{ name: 'Взрослый', priceKopecks: 150000, capacity: 10, description: null }],
})

const withParams = (params: Record<string, string>) =>
  searchParamsGet.mockImplementation((key: string) => params[key] ?? null)

const banner = () => screen.queryByRole('status', { name: 'Черновик создан' })

beforeEach(() => {
  vi.clearAllMocks()
  searchParamsGet.mockReturnValue(null)
  window.scrollTo = vi.fn()
})

describe('new walk form — redirect after creating a draft', () => {
  it('opens the new draft with ?created=1', async () => {
    createWalkFullMock.mockResolvedValue({ ok: true, id: 'walk-9' })
    const { container } = render(<WalkNewForm guides={GUIDES} />)
    fireEvent.change(screen.getByLabelText(/Название/), { target: { value: 'Утки' } })
    fireEvent.change(container.querySelector('input[type="datetime-local"]') as HTMLInputElement, { target: { value: '2030-06-01T09:00' } })
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Создать черновик' }))
    await waitFor(() => expect(pushMock).toHaveBeenCalledWith('/admin/walks/walk-9?created=1'))
  })
})

describe('walk edit form — «draft created» banner', () => {
  it('shows the banner on a draft opened with ?created=1', () => {
    withParams({ created: '1' })
    render(<WalkEditForm walk={bareDraft()} guides={GUIDES} />)
    expect(banner()).toBeInTheDocument()
    expect(banner()).toHaveTextContent('Черновик создан')
    expect(banner()).toHaveTextContent('не виден на сайте')
  })

  it('lists the fields still missing for publishing', () => {
    withParams({ created: '1' })
    render(<WalkEditForm walk={bareDraft()} guides={GUIDES} />)
    const text = banner()?.textContent ?? ''
    expect(text).toContain('Чтобы опубликовать, заполните:')
    for (const field of ['Подзаголовок', 'Описание', 'Дата окончания', 'Локация', 'URL фото', 'Подпись к фото', 'Место встречи', 'Как добраться', 'Сопровождение', 'Важная информация']) {
      expect(text).toContain(field)
    }
    // Filled at creation — not listed
    expect(text).not.toContain('Дата начала')
    expect(text).not.toMatch(/(^|[^\p{L}])Гид([^\p{L}]|$)/u)
  })

  it('the list updates while the admin fills a field', () => {
    withParams({ created: '1' })
    render(<WalkEditForm walk={bareDraft()} guides={GUIDES} />)
    expect(banner()).toHaveTextContent('Подзаголовок')
    fireEvent.change(screen.getByLabelText(/Подзаголовок/), { target: { value: 'Для новичков' } })
    expect(banner()).not.toHaveTextContent('Подзаголовок')
  })

  it('says the draft is ready when nothing is missing', () => {
    withParams({ created: '1' })
    render(<WalkEditForm walk={completeDraft()} guides={GUIDES} />)
    expect(banner()).toHaveTextContent('Все поля заполнены — черновик можно опубликовать')
    expect(banner()).not.toHaveTextContent('Чтобы опубликовать, заполните:')
  })

  it('no banner without ?created=1', () => {
    render(<WalkEditForm walk={bareDraft()} guides={GUIDES} />)
    expect(banner()).toBeNull()
  })

  it('no banner when the walk is no longer a draft', () => {
    withParams({ created: '1' })
    render(<WalkEditForm walk={{ ...completeDraft(), status: 'ACTIVE' }} guides={GUIDES} />)
    expect(banner()).toBeNull()
  })
})
