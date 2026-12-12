import { describe, it, expect } from 'vitest'
import { parsePage, listKey, MAX_PAGE } from '@/app/admin/_shared/listUtils'

describe('parsePage — malformed input falls back to page 1 (C1)', () => {
  it.each([
    ['abc'], [''], [undefined], ['-3'], ['0'], ['2abc'], ['1.5'], ['Infinity'], ['NaN'], [' 2'], ['0x10'], ['1e3'],
  ])('%j -> 1', (raw) => {
    const page = parsePage(raw)
    expect(page).toBe(1)
    expect(Number.isNaN(page)).toBe(false)
  })

  it('an empty array -> 1', () => {
    expect(parsePage([])).toBe(1)
  })
})

describe('parsePage — valid input and clamping (C2)', () => {
  it('keeps a page inside the range', () => {
    expect(parsePage('3', 10)).toBe(3)
  })

  it('keeps any positive page when totalPages is unknown', () => {
    expect(parsePage('5')).toBe(5)
  })

  it('clamps a page above totalPages to the last page', () => {
    expect(parsePage('99', 5)).toBe(5)
  })

  it('returns 1 when there are no pages', () => {
    expect(parsePage('2', 0)).toBe(1)
  })

  it('takes the first value of a repeated param', () => {
    expect(parsePage(['4', '7'], 10)).toBe(4)
  })

  it('caps a huge number at MAX_PAGE so skip stays a safe integer', () => {
    const page = parsePage('99999999999999999999')
    expect(Number.isInteger(page)).toBe(true)
    expect(page).toBeLessThanOrEqual(MAX_PAGE)
    expect(Number.isSafeInteger(MAX_PAGE * 100)).toBe(true)
  })
})

describe('listKey — Suspense key for a list section (C16)', () => {
  it('differs between pages', () => {
    expect(listKey({ page: '1' })).not.toBe(listKey({ page: '2' }))
  })

  it.each([
    [{ q: 'утка' }, { q: 'гусь' }],
    [{ status: 'NEW' }, { status: 'CLOSED' }],
    [{ tab: 'all' }, { tab: 'draft' }],
  ])('differs when a filter changes: %j vs %j', (a, b) => {
    expect(listKey(a)).not.toBe(listKey(b))
  })

  it('is the same for the same params in a different order', () => {
    expect(listKey({ q: 'a', tab: 'all', page: '2' })).toBe(listKey({ page: '2', tab: 'all', q: 'a' }))
  })

  it('is the same for multi-value params in a different order', () => {
    expect(listKey({ status: ['NEW', 'OPEN'] })).toBe(listKey({ status: ['OPEN', 'NEW'] }))
  })

  it('ignores undefined params', () => {
    expect(listKey({ q: undefined })).toBe(listKey({}))
  })

  it('does not confuse a value containing a separator with two params', () => {
    expect(listKey({ q: 'a&tab=all' })).not.toBe(listKey({ q: 'a', tab: 'all' }))
  })
})
