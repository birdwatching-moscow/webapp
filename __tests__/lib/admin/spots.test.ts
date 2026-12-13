import { describe, it, expect } from 'vitest'
import { capacityBelowSoldError, spotsLeftError } from '@/lib/admin/spots'

// «Мест осталось» can never exceed «Мест всего»

describe('spotsLeftError', () => {
  it('no error while seats left ≤ total', () => {
    expect(spotsLeftError(0, 11)).toBeNull()
    expect(spotsLeftError(5, 11)).toBeNull()
    expect(spotsLeftError(11, 11)).toBeNull()
  })

  it('explains the limit when seats left > total', () => {
    expect(spotsLeftError(12, 11)).toBe('Не может быть больше, чем мест всего (11)')
  })

  it('a negative number is an error too', () => {
    expect(spotsLeftError(-1, 11)).toBe('Не может быть меньше 0')
  })
})

describe('capacityBelowSoldError', () => {
  it('no error while total ≥ sold', () => {
    expect(capacityBelowSoldError(10, 0)).toBeNull()
    expect(capacityBelowSoldError(10, 10)).toBeNull()
  })

  it('names both numbers when total < sold', () => {
    expect(capacityBelowSoldError(8, 10)).toBe('Мест всего (8) меньше, чем уже продано билетов (10)')
  })
})
