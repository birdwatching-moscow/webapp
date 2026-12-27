import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'

// e2e-p3c: opening an expedition must not mark the form unsaved. The date section recomputes the
// duration on mount; when that equals the stored duration, nothing changed. Before the fix the form
// was «unsaved» on every load, so a draft could never be published (Publish needs nothing unsaved).

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => ({ get: () => null }),
}))
vi.mock('@/app/admin/expeditions/_actions', () => ({
  updateExpedition: vi.fn(),
  publishExpedition: vi.fn(),
  cancelExpedition: vi.fn(),
  deleteExpedition: vi.fn(),
  reactivateExpedition: vi.fn(),
  copyExpedition: vi.fn(),
}))

import { ExpeditionEditForm } from '@/app/admin/expeditions/[id]/ExpeditionEditForm'

type Props = ComponentProps<typeof ExpeditionEditForm>

const UNSAVED = 'Несохранённые изменения'
const day = (n: number) => ({
  id: `d${n}`, dayNumber: n, title: `День ${n}`, description: 'Описание', photoUrl: '/p.jpg', photoCredit: 'Фото',
})

/** Everything publishing needs, three days from 2099-12-20 to 2099-12-22. */
const completeDraft = (overrides: Record<string, unknown> = {}) => ({
  id: 'exp-1',
  title: 'Дагестан',
  description: 'Описание',
  startsAt: '2099-12-20',
  endsAt: '2099-12-22',
  coverPhotoUrl: '/cover.jpg',
  coverPhotoCredit: 'Фото',
  coverPhotoAlt: 'Кряква на пруду',
  galleryItems: [{ url: '/g.jpg', species: 'Птица', author: 'Мария' }],
  checklistItems: [{ title: 'Что взять', text: 'Бинокль' }],
  durationDays: 3,
  aboutTitle: 'О поездке',
  aboutText: 'Текст',
  difficulty: 4,
  includedItems: ['Трансфер'],
  excludedItems: ['Перелёт'],
  ticketTypes: [{ key: 't1', name: 'Стандартный', priceRub: '90000', capacity: '8', description: 'Проживание' }],
  totalSpots: 8,
  spotsLeft: 8,
  status: 'DRAFT',
  guideIds: ['1'],
  days: [day(1), day(2), day(3)],
  ...overrides,
}) as unknown as Props['expedition']

const GUIDES = [{ id: 1, name: 'Гид' }] as unknown as Props['guides']

describe('opening an expedition', () => {
  it('does not mark the form unsaved when the stored duration matches the dates', () => {
    render(<ExpeditionEditForm expedition={completeDraft()} guides={GUIDES} />)
    expect(screen.queryByText(UNSAVED, { selector: '[class*="dirtyHint"]' })).toBeNull()
  })

  it('lets a complete draft be published straight away', () => {
    render(<ExpeditionEditForm expedition={completeDraft()} guides={GUIDES} />)
    expect(screen.getByRole('button', { name: 'Опубликовать' })).toBeEnabled()
  })

  it('still marks it unsaved when the dates imply a different duration than the stored one', () => {
    render(<ExpeditionEditForm expedition={completeDraft({ durationDays: 5 })} guides={GUIDES} />)
    expect(screen.getByText(UNSAVED, { selector: '[class*="dirtyHint"]' })).toBeInTheDocument()
  })
})
