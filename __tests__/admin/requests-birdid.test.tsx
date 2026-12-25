import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'

// birdid-application-form SC14: BIRDID requests in /admin/requests and analytics.

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/app/admin/requests/_actions', () => ({
  deleteRequest: vi.fn(),
  updateRequestStatus: vi.fn(),
  getRequestMessage: vi.fn(() => new Promise(() => {})),
}))

import { ALL_TYPES, STANDALONE_TYPES, TYPE_LABELS } from '@/app/admin/requests/_constants'
import { parseRequestsParams } from '@/app/admin/requests/_params'
import { typeFilterLabel } from '@/app/admin/requests/_typeFilter'
import { RequestsFilters } from '@/app/admin/requests/RequestsFilters'
import { StatusPicker } from '@/app/admin/requests/StatusPicker'
import { RequestType } from '@/lib/enums'

beforeEach(() => {
  vi.clearAllMocks()
})

describe('BIRDID labels and params', () => {
  it('the label is «BirdID»', () => {
    expect(TYPE_LABELS.BIRDID).toBe('BirdID')
  })

  it('lib/enums mirrors the new type', () => {
    expect(RequestType.BIRDID).toBe('BIRDID')
  })

  it('stands on its own in the filter, right after Экспедиция', () => {
    expect(STANDALONE_TYPES).toEqual(['EXPEDITION', 'BIRDID', 'CERTIFICATE', 'QUESTION'])
    expect(ALL_TYPES).toHaveLength(7)
  })

  it('parseRequestsParams keeps BIRDID', () => {
    expect(parseRequestsParams({ type: 'BIRDID' }).types).toEqual(['BIRDID'])
    expect(parseRequestsParams({ type: ['BIRDID', 'QUESTION'] }).types).toEqual(['BIRDID', 'QUESTION'])
  })

  it('typeFilterLabel shows «BirdID» when only it is selected', () => {
    expect(typeFilterLabel(['BIRDID'])).toBe('BirdID')
  })
})

describe('type filter dropdown — BirdID', () => {
  const openDropdown = () => {
    render(<RequestsFilters initial={{ q: '', statuses: [], types: [] }} />)
    fireEvent.click(screen.getByRole('button', { name: /Все типы/ }))
  }
  const box = (name: string) => within(screen.getByRole('listbox')).getByRole('checkbox', { name }) as HTMLInputElement

  it('lists a «BirdID» checkbox', () => {
    openDropdown()
    expect(box('BirdID')).toBeInTheDocument()
  })

  it('«Выбрать все» also selects BirdID', () => {
    openDropdown()
    fireEvent.click(within(screen.getByRole('listbox')).getByRole('button', { name: 'Выбрать все' }))
    expect(box('BirdID').checked).toBe(true)
    expect(box('Экспедиция').checked).toBe(true)
    expect(box('Лекция').checked).toBe(true)
  })
})

describe('StatusPicker — BirdID', () => {
  const options = (type: string) => {
    render(<StatusPicker id="r1" status="OPEN" type={type} />)
    fireEvent.click(screen.getByRole('button', { name: /Открыта/ }))
    return within(screen.getByRole('menu')).getAllByRole('menuitem').map(el => el.textContent?.replace('✓', '').trim())
  }

  it('offers «Лист ожидания» for a BIRDID request', () => {
    expect(options('BIRDID')).toEqual(['Лист ожидания', 'Открыта', 'В работе', 'Закрыта'])
  })
})
