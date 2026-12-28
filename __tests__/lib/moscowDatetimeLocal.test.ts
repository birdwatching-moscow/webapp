import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { toMoscowDatetimeLocal, parseMoscowDatetimeLocal } from '@/lib/moscowTime'

// The admin's <input type="datetime-local"> value is Moscow wall-clock time, whatever
// time zone the server (or the test runner) is in.

const originalTz = process.env.TZ
beforeAll(() => { process.env.TZ = 'America/New_York' })
afterAll(() => { process.env.TZ = originalTz })

describe('toMoscowDatetimeLocal', () => {
  it('shows a stored instant as Moscow wall-clock time', () => {
    expect(toMoscowDatetimeLocal(new Date('2026-12-20T06:00:00Z'))).toBe('2026-12-20T09:00')
  })

  it('moves to the next Moscow day when UTC is still on the previous one', () => {
    expect(toMoscowDatetimeLocal(new Date('2026-12-20T22:30:00Z'))).toBe('2026-12-21T01:30')
  })
})

describe('parseMoscowDatetimeLocal', () => {
  it('reads the input value as Moscow time', () => {
    expect(parseMoscowDatetimeLocal('2026-12-20T09:00').toISOString()).toBe('2026-12-20T06:00:00.000Z')
  })

  it('round-trips: opening and saving the form does not move the walk', () => {
    const stored = new Date('2027-03-01T04:15:00Z')
    expect(parseMoscowDatetimeLocal(toMoscowDatetimeLocal(stored)).getTime()).toBe(stored.getTime())
  })

  it.each([[''], ['not a date']])('%j gives an invalid date', (value) => {
    expect(Number.isNaN(parseMoscowDatetimeLocal(value).getTime())).toBe(true)
  })
})
