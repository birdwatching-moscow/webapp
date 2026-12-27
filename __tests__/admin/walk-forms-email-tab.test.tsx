import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import type { ComponentProps } from 'react'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => ({ get: () => null }),
}))
vi.mock('@/app/admin/walks/_actions', () => ({
  updateWalkFull: vi.fn(),
  createWalkFull: vi.fn(),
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

type EditProps = ComponentProps<typeof WalkEditForm>

const NEW_HELP = 'Напоминание с информацией из билета отправляется за указанное количество дней до начала прогулки.'
const OLD_HELP = /заполнены и тема, и текст/

const FUTURE = '2030-06-01T09:00'
const FUTURE_END = '2030-06-01T12:00'

const fullWalk = (overrides: Record<string, unknown> = {}) => ({
  id: 'walk-1',
  title: 'Утки',
  subtitle: 'Осень',
  description: 'Описание',
  startsAt: FUTURE,
  endsAt: FUTURE_END,
  location: 'Парк',
  coverPhotoUrl: 'https://example.com/c.jpg',
  coverPhotoCredit: 'Фото: Иван Иванов',
  coverPhotoAlt: 'Кряква на пруду',
  guideId: 1,
  status: 'DRAFT',
  reminderDaysBefore: 3 as number | null,
  ticketDateTime: '1 июня · 09:00–12:00',
  meetingPoint: 'Вход',
  directions: 'Метро',
  accompaniment: 'Гид',
  importantInfo: 'Сапоги',
  ticketTypes: [{ name: 'Стандартный', priceKopecks: 50000, capacity: 10, description: null }],
  ...overrides,
}) as unknown as EditProps['walk']

const GUIDES = [{ id: 1, name: 'Алексей' }] as EditProps['guides']

const renderEdit = (overrides: Record<string, unknown> = {}) =>
  render(<WalkEditForm walk={fullWalk(overrides)} guides={GUIDES} />)

const openTicketInfo = () => fireEvent.click(screen.getByRole('button', { name: 'Информация в билете' }))

beforeEach(() => vi.clearAllMocks())

describe('no «Письма» tab (SC1)', () => {
  it('edit form has no «Письма» tab, sub-tabs or subject inputs', () => {
    renderEdit()
    expect(screen.queryByRole('button', { name: 'Письма' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'При покупке' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Напоминание' })).toBeNull()
    openTicketInfo()
    expect(screen.queryByText('Тема письма')).toBeNull()
    expect(screen.queryByText('Текст письма')).toBeNull()
  })

  it('new form has no «Email»/«Письма» tab', () => {
    render(<WalkNewForm guides={GUIDES} />)
    expect(screen.queryByRole('button', { name: 'Email' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Письма' })).toBeNull()
    expect(screen.queryByText('Тема письма')).toBeNull()
  })
})

describe('reminder selector in «Информация в билете» (SC2)', () => {
  it('shows the selector with buttons 1–5, the stored value pressed and the new help text', () => {
    renderEdit({ reminderDaysBefore: 3 })
    openTicketInfo()
    expect(screen.getByText('За сколько дней до прогулки')).toBeInTheDocument()
    for (const n of ['1', '2', '3', '4', '5']) {
      expect(screen.getByRole('button', { name: n })).toBeInTheDocument()
    }
    expect(screen.getByRole('button', { name: '3' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: '1' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByText(NEW_HELP)).toBeInTheDocument()
    expect(screen.queryByText(OLD_HELP)).toBeNull()
  })

  it('new form has «Информация в билете» with all fields and the selector defaulting to 1', () => {
    render(<WalkNewForm guides={GUIDES} />)
    openTicketInfo()
    expect(screen.getByText('За сколько дней до прогулки')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '1' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText(NEW_HELP)).toBeInTheDocument()
    for (const label of ['Дата и время', 'Место встречи', 'Как добраться', 'Сопровождение', 'Важная информация']) {
      expect(screen.getByText(label)).toBeInTheDocument()
    }
  })

  it('defaults to 1 when the walk has no stored value', () => {
    renderEdit({ reminderDaysBefore: null })
    openTicketInfo()
    expect(screen.getByRole('button', { name: '1' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('clicking a value selects it and marks the form dirty', () => {
    renderEdit({ reminderDaysBefore: 1 })
    openTicketInfo()
    fireEvent.click(screen.getByRole('button', { name: '5' }))
    expect(screen.getByRole('button', { name: '5' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('Несохранённые изменения')).toBeInTheDocument()
  })
})

describe('publishing without email texts (SC3)', () => {
  it('a fully filled draft without any email subject/body can be published', () => {
    renderEdit()
    expect(screen.getByRole('button', { name: 'Опубликовать' })).toBeEnabled()
  })
})
