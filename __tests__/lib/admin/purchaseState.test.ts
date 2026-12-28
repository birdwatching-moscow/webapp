import { describe, it, expect } from 'vitest'
import { purchaseState, purchaseStateLabel } from '@/lib/admin/purchaseState'

// walk-all-tickets SC1, SC2

const NOW = new Date('2026-12-14T10:00:00Z')
const BEFORE = new Date('2026-12-14T09:59:00Z')
const AFTER = new Date('2026-12-14T10:15:00Z')

describe('purchaseState (SC1)', () => {
  it.each([BEFORE, NOW, AFTER])('PAID is paid whatever the hold time (%s)', (expiresAt) => {
    expect(purchaseState('PAID', expiresAt, NOW)).toBe('paid')
  })

  it.each(['PENDING', 'AWAITING_PAYMENT'] as const)('%s with the hold still running is held', (status) => {
    expect(purchaseState(status, AFTER, NOW)).toBe('held')
  })

  it.each(['PENDING', 'AWAITING_PAYMENT'] as const)('%s whose hold has ended (before or exactly now) is failed', (status) => {
    expect(purchaseState(status, BEFORE, NOW)).toBe('failed')
    expect(purchaseState(status, NOW, NOW)).toBe('failed')
  })

  it.each(['FAILED', 'EXPIRED'] as const)('%s is failed even if the hold time is in the future', (status) => {
    expect(purchaseState(status, AFTER, NOW)).toBe('failed')
  })
})

describe('purchaseStateLabel (SC2)', () => {
  const TZ = 'Europe/Moscow' // UTC+3

  it('paid → «Оплачен»', () => {
    expect(purchaseStateLabel({ status: 'PAID', expiresAt: AFTER, now: NOW, timeZone: TZ })).toBe('Оплачен')
  })

  it('held → «Бронь до HH:MM» in the given time zone', () => {
    expect(purchaseStateLabel({ status: 'AWAITING_PAYMENT', expiresAt: AFTER, now: NOW, timeZone: TZ })).toBe('Бронь до 13:15')
    expect(purchaseStateLabel({ status: 'PENDING', expiresAt: AFTER, now: NOW, timeZone: 'UTC' })).toBe('Бронь до 10:15')
  })

  it('unpaid with the hold over → «Не оплачен»', () => {
    expect(purchaseStateLabel({ status: 'AWAITING_PAYMENT', expiresAt: BEFORE, now: NOW, timeZone: TZ })).toBe('Не оплачен')
  })

  it('FAILED → «Ошибка оплаты», EXPIRED → «Бронь истекла»', () => {
    expect(purchaseStateLabel({ status: 'FAILED', expiresAt: BEFORE, now: NOW, timeZone: TZ })).toBe('Ошибка оплаты')
    expect(purchaseStateLabel({ status: 'EXPIRED', expiresAt: BEFORE, now: NOW, timeZone: TZ })).toBe('Бронь истекла')
  })
})
