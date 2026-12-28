import { describe, it, expect } from 'vitest'
import { assertLocalDatabase, assertSafePayments } from '@/perf/scripts/lib/guards'

// performance-testing SC3: perf scripts write only to a local DB, and never with real payments.

describe('assertLocalDatabase', () => {
  it.each([
    'postgresql://postgres:devpassword@localhost:5432/birdwatching_moscow',
    'postgresql://postgres:pw@127.0.0.1:5432/db',
    'postgres://u@localhost/db',
  ])('accepts %s', (url) => {
    expect(() => assertLocalDatabase(url)).not.toThrow()
  })

  it.each([
    'postgresql://u:p@10.0.0.5:5432/birdwatching_moscow',
    'postgresql://u:p@db.selectel.ru:5432/db',
    'postgresql://u:p@localhost.evil.ru:5432/db',
  ])('rejects %s', (url) => {
    expect(() => assertLocalDatabase(url)).toThrow(/local/i)
  })

  it('rejects a missing or malformed URL', () => {
    expect(() => assertLocalDatabase(undefined)).toThrow(/DATABASE_URL/)
    expect(() => assertLocalDatabase('not a url')).toThrow(/DATABASE_URL/)
  })

  it('never echoes the password', () => {
    try {
      assertLocalDatabase('postgresql://u:supersecret@10.0.0.5:5432/db')
    } catch (err) {
      expect(String(err)).not.toContain('supersecret')
    }
  })
})

// [R2] SC3 + robokassa-payment SC47: the stub (default) never reaches Robokassa, and test mode
// (IsTest=1) moves no money; live mode would create real invoices.
describe('assertSafePayments', () => {
  it.each([
    ['unset', undefined],
    ['stub', 'stub'],
    ['test', 'test'],
  ])('accepts %s', (_name, mode) => {
    expect(() => assertSafePayments({ mode })).not.toThrow()
  })

  it('rejects live mode', () => {
    expect(() => assertSafePayments({ mode: 'live' })).toThrow(/ROBOKASSA_MODE/)
  })

  it('rejects an unknown mode', () => {
    expect(() => assertSafePayments({ mode: 'sandbox' })).toThrow(/ROBOKASSA_MODE/)
  })
})
