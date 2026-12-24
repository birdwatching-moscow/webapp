import { describe, it, expect } from 'vitest'
import { kopecksToString, parseOutSum, formatOutSum6 } from '@/lib/payments/money'

describe('kopecksToString', () => {
  it.each([
    [1, '0.01'],
    [99, '0.99'],
    [100, '1.00'],
    [150000, '1500.00'],
    [10, '0.10'],
    [1000, '10.00'],
  ])('converts %i kopecks → "%s"', (kopecks, expected) => {
    expect(kopecksToString(kopecks)).toBe(expected)
  })

  it('uses integer arithmetic — no float drift on awkward values', () => {
    expect(kopecksToString(3)).toBe('0.03')
    expect(kopecksToString(7)).toBe('0.07')
    expect(kopecksToString(33333)).toBe('333.33')
  })

  it('always returns exactly two decimal places', () => {
    const result = kopecksToString(100)
    const [, decimals] = result.split('.')
    expect(decimals).toHaveLength(2)
  })

  it('converts 0 kopecks to "0.00"', () => {
    expect(kopecksToString(0)).toBe('0.00')
  })
})

// Spec: dev/specs/robokassa-payment/spec.md — SC5.
describe('parseOutSum (SC5)', () => {
  it.each([
    ['100.000000', 10000],
    ['100.00', 10000],
    ['99.9', 9990],
    ['0.01', 1],
    ['1500', 150000],
    ['1500.500000', 150050],
  ])('%j -> %i kopecks', (value, kopecks) => {
    expect(parseOutSum(value)).toBe(kopecks)
  })

  it.each(['', 'abc', '-1', '1,5', '10.005000', '1e3', '1.0000000', '1.', '.5', ' 1.00', '1.00 '])(
    '%j is not an amount',
    (value) => {
      expect(parseOutSum(value)).toBeUndefined()
    },
  )
})

describe('formatOutSum6', () => {
  it.each([
    [10000, '100.000000'],
    [1, '0.010000'],
    [150050, '1500.500000'],
  ])('%i kopecks -> %j', (kopecks, value) => {
    expect(formatOutSum6(kopecks)).toBe(value)
  })

  it('round-trips through parseOutSum', () => {
    expect(parseOutSum(formatOutSum6(123456))).toBe(123456)
  })
})
