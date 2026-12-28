import { describe, it, expect } from 'vitest'
import { parseRequestsParams } from '@/app/admin/requests/_params'
import { privateGroupState, togglePrivateGroup, typeFilterLabel } from '@/app/admin/requests/_typeFilter'

// private-request-types SC7–SC10

const PRIVATE = ['PRIVATE_WALK', 'PRIVATE_CONSULTATION', 'PRIVATE_LECTURE'] as const

describe('parseRequestsParams — private types (SC7)', () => {
  it('keeps the three private types', () => {
    expect(parseRequestsParams({ type: [...PRIVATE] }).types).toEqual([...PRIVATE])
  })

  it('drops the legacy PRIVATE_EVENT value', () => {
    const f = parseRequestsParams({ type: ['PRIVATE_EVENT', 'CERTIFICATE'] })
    expect(f.types).toEqual(['CERTIFICATE'])
  })

  it('a lone PRIVATE_EVENT bookmark means no type filter', () => {
    const f = parseRequestsParams({ type: 'PRIVATE_EVENT' })
    expect(f.types).toEqual([])
    expect(f.hasFilters).toBe(false)
  })
})

describe('privateGroupState (SC8)', () => {
  it('none selected → none', () => {
    expect(privateGroupState([])).toBe('none')
    expect(privateGroupState(['EXPEDITION', 'CERTIFICATE'])).toBe('none')
  })

  it('one or two selected → some', () => {
    expect(privateGroupState(['PRIVATE_WALK'])).toBe('some')
    expect(privateGroupState(['PRIVATE_WALK', 'PRIVATE_LECTURE', 'EXPEDITION'])).toBe('some')
  })

  it('all three selected → all', () => {
    expect(privateGroupState([...PRIVATE])).toBe('all')
    expect(privateGroupState(['CERTIFICATE', ...PRIVATE])).toBe('all')
  })
})

describe('togglePrivateGroup (SC9)', () => {
  it('from none → adds all three private kinds', () => {
    expect(togglePrivateGroup([])).toEqual(expect.arrayContaining([...PRIVATE]))
    expect(togglePrivateGroup([])).toHaveLength(3)
  })

  it('from some → adds the missing ones without duplicates', () => {
    const next = togglePrivateGroup(['PRIVATE_LECTURE'])
    expect(next).toHaveLength(3)
    expect(next).toEqual(expect.arrayContaining([...PRIVATE]))
  })

  it('from all → removes the three private kinds', () => {
    expect(togglePrivateGroup([...PRIVATE])).toEqual([])
  })

  it('keeps non-private selections in both directions', () => {
    const on = togglePrivateGroup(['EXPEDITION'])
    expect(on).toContain('EXPEDITION')
    expect(on).toHaveLength(4)
    expect(togglePrivateGroup(['EXPEDITION', ...PRIVATE])).toEqual(['EXPEDITION'])
  })
})

describe('typeFilterLabel (SC10)', () => {
  it('nothing selected → «Все типы»', () => {
    expect(typeFilterLabel([])).toBe('Все типы')
  })

  it('one type → its full label', () => {
    expect(typeFilterLabel(['PRIVATE_LECTURE'])).toBe('Частная лекция')
    expect(typeFilterLabel(['PRIVATE_WALK'])).toBe('Частная прогулка')
    expect(typeFilterLabel(['PRIVATE_CONSULTATION'])).toBe('Частная консультация')
    expect(typeFilterLabel(['EXPEDITION'])).toBe('Экспедиция')
  })

  it('exactly the three private kinds → «Частные»', () => {
    expect(typeFilterLabel([...PRIVATE])).toBe('Частные')
  })

  it('anything else → «N выбрано»', () => {
    expect(typeFilterLabel(['EXPEDITION', 'PRIVATE_WALK'])).toBe('2 выбрано')
    expect(typeFilterLabel(['EXPEDITION', ...PRIVATE])).toBe('4 выбрано')
  })
})
