import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'

// private-request-types SC11 (grouped filter) and SC12 (table type cell)

const { pushMock } = vi.hoisted(() => ({ pushMock: vi.fn() }))

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: pushMock }) }))
vi.mock('@/app/admin/requests/_actions', () => ({
  deleteRequest: vi.fn(),
  updateRequestStatus: vi.fn(),
  getRequestMessage: vi.fn(() => new Promise(() => {})),
}))

import { RequestsFilters } from '@/app/admin/requests/RequestsFilters'
import { RequestsTable, type RequestRow } from '@/app/admin/requests/RequestsTable'

const renderFilters = (types: string[] = []) =>
  render(<RequestsFilters initial={{ q: '', statuses: [], types }} />)

const openTypeDropdown = (triggerText: string) =>
  fireEvent.click(screen.getByRole('button', { name: new RegExp(triggerText) }))

const listbox = () => screen.getByRole('listbox')
const groupBox = () => within(listbox()).getByRole('checkbox', { name: 'Частные' }) as HTMLInputElement
const childBox = (name: string) => within(listbox()).getByRole('checkbox', { name }) as HTMLInputElement

beforeEach(() => {
  vi.clearAllMocks()
})

describe('type filter — «Частные» group (SC11)', () => {
  it('renders the group checkbox with its three children', () => {
    renderFilters()
    openTypeDropdown('Все типы')
    expect(groupBox()).toBeInTheDocument()
    for (const name of ['Прогулка', 'Консультация', 'Лекция']) {
      expect(childBox(name)).toBeInTheDocument()
    }
    for (const name of ['Экспедиция', 'Сертификат']) {
      expect(childBox(name)).toBeInTheDocument()
    }
  })

  it('the children sit inside the group, after its checkbox', () => {
    renderFilters()
    openTypeDropdown('Все типы')
    const group = screen.getByRole('group', { name: 'Частные' })
    for (const name of ['Прогулка', 'Консультация', 'Лекция']) {
      expect(within(group).getByRole('checkbox', { name })).toBeInTheDocument()
    }
  })

  it('clicking the group checks all three children', () => {
    renderFilters()
    openTypeDropdown('Все типы')
    fireEvent.click(groupBox())
    expect(childBox('Прогулка').checked).toBe(true)
    expect(childBox('Консультация').checked).toBe(true)
    expect(childBox('Лекция').checked).toBe(true)
    expect(groupBox().checked).toBe(true)
    expect(screen.getByRole('button', { name: /Частные/, expanded: true })).toBeInTheDocument()
  })

  it('clicking the checked group clears the children', () => {
    renderFilters(['PRIVATE_WALK', 'PRIVATE_CONSULTATION', 'PRIVATE_LECTURE'])
    openTypeDropdown('Частные')
    fireEvent.click(groupBox())
    expect(childBox('Прогулка').checked).toBe(false)
    expect(childBox('Лекция').checked).toBe(false)
    expect(groupBox().checked).toBe(false)
  })

  it('with one child checked the group is indeterminate', () => {
    renderFilters(['PRIVATE_WALK'])
    openTypeDropdown('Частная прогулка')
    expect(groupBox().indeterminate).toBe(true)
    expect(groupBox().checked).toBe(false)
  })

  it('checking a child updates the group state', () => {
    renderFilters()
    openTypeDropdown('Все типы')
    fireEvent.click(childBox('Лекция'))
    expect(groupBox().indeterminate).toBe(true)
    fireEvent.click(childBox('Прогулка'))
    fireEvent.click(childBox('Консультация'))
    expect(groupBox().indeterminate).toBe(false)
    expect(groupBox().checked).toBe(true)
  })

  it('the group toggle leaves other types selected', () => {
    renderFilters(['EXPEDITION'])
    openTypeDropdown('Экспедиция')
    fireEvent.click(groupBox())
    expect(childBox('Экспедиция').checked).toBe(true)
    expect(screen.getByRole('button', { name: /4 выбрано/ })).toBeInTheDocument()
  })
})

const row = (over: Partial<RequestRow>): RequestRow => ({
  id: 'req-a', name: 'Анна', email: 'a@test.com', type: 'CERTIFICATE', expeditionTitle: null,
  status: 'NEW', createdAt: '1 дек. 2026, 10:00', ...over,
})

describe('requests table — private type cell (SC12)', () => {
  it('a consultation row shows «Консультация» with the «Частная заявка» hint', () => {
    render(<RequestsTable requests={[row({ type: 'PRIVATE_CONSULTATION' })]} />)
    const cell = screen.getByText('Консультация').closest('td') as HTMLElement
    expect(within(cell).getByText('Частная заявка')).toBeInTheDocument()
  })

  it('a certificate row has no private hint', () => {
    render(<RequestsTable requests={[row({ type: 'CERTIFICATE' })]} />)
    expect(screen.getByText('Сертификат')).toBeInTheDocument()
    expect(screen.queryByText('Частная заявка')).toBeNull()
  })

  it('the modal title is the full label', () => {
    render(<RequestsTable requests={[row({ type: 'PRIVATE_LECTURE' })]} />)
    fireEvent.click(screen.getByText('Анна', { selector: 'td' }))
    expect(within(screen.getByRole('dialog')).getByText('Частная лекция')).toBeInTheDocument()
  })
})
