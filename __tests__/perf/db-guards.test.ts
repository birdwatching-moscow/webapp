import { describe, it, expect } from 'vitest'
import { assertLocalDatabase, assertSafePayments, assertTestYooKassaKey } from '@/perf/scripts/lib/guards'

// performance-testing SC3: perf scripts write only to a local DB, and only with a YooKassa test shop.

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

describe('assertTestYooKassaKey', () => {
  it('accepts a test-shop key', () => {
    expect(() => assertTestYooKassaKey('test_abc123')).not.toThrow()
  })

  it.each(['live_abc123', '', undefined])('rejects %s', (key) => {
    expect(() => assertTestYooKassaKey(key)).toThrow(/test/i)
  })

  it('never echoes the key', () => {
    try {
      assertTestYooKassaKey('live_topsecret')
    } catch (err) {
      expect(String(err)).not.toContain('topsecret')
    }
  })
})

// [R2] SC3: the app's stub (default) never reaches YooKassa; live mode only with a test shop.
describe('assertSafePayments', () => {
  it.each([
    ['unset', undefined, undefined],
    ['stub', 'stub', undefined],
    ['stub, even with a live key lying around', 'stub', 'live_abc'],
    ['live with a test-shop key', 'live', 'test_abc'],
  ])('accepts %s', (_name, mode, secretKey) => {
    expect(() => assertSafePayments({ mode, secretKey })).not.toThrow()
  })

  it.each([
    ['live with a live key', 'live', 'live_abc'],
    ['live without a key', 'live', undefined],
  ])('rejects %s', (_name, mode, secretKey) => {
    expect(() => assertSafePayments({ mode, secretKey })).toThrow(/test/i)
  })

  it('rejects an unknown mode', () => {
    expect(() => assertSafePayments({ mode: 'sandbox', secretKey: 'test_abc' })).toThrow(/YOOKASSA_MODE/)
  })
})
