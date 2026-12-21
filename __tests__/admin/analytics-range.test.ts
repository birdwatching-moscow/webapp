import { describe, it, expect } from 'vitest'
import { parseAnalyticsParams, DEFAULT_RANGE_DAYS, MAX_RANGE_DAYS } from '@/lib/admin/analytics/range'

// 2026-12-21 13:00 MSK
const NOW = new Date('2026-12-21T10:00:00Z')

describe('parseAnalyticsParams — defaults (SC-1)', () => {
  it('uses the last 30 Moscow days ending today and weekly granularity', () => {
    const r = parseAnalyticsParams({}, NOW)
    expect(DEFAULT_RANGE_DAYS).toBe(30)
    expect(r).toMatchObject({ from: '2026-11-22', to: '2026-12-21', granularity: 'week', adjusted: false })
    expect(r.fromUtc.toISOString()).toBe('2026-11-21T21:00:00.000Z')
    expect(r.toUtcExclusive.toISOString()).toBe('2026-12-21T21:00:00.000Z')
  })

  it('takes "today" in Moscow, not UTC (22:00Z is already the next Moscow day)', () => {
    const r = parseAnalyticsParams({}, new Date('2026-12-21T22:00:00Z'))
    expect(r.to).toBe('2026-12-22')
  })
})

describe('parseAnalyticsParams — explicit range (SC-1)', () => {
  it('converts inclusive Moscow dates to a half-open UTC range', () => {
    const r = parseAnalyticsParams({ from: '2026-12-01', to: '2026-12-31', granularity: 'month' }, NOW)
    expect(r).toMatchObject({ from: '2026-12-01', to: '2026-12-31', granularity: 'month', adjusted: false })
    expect(r.fromUtc.toISOString()).toBe('2026-11-30T21:00:00.000Z')
    expect(r.toUtcExclusive.toISOString()).toBe('2026-12-31T21:00:00.000Z')
  })

  it('accepts a one-day range and exactly the maximum length', () => {
    expect(MAX_RANGE_DAYS).toBe(366)
    expect(parseAnalyticsParams({ from: '2026-12-05', to: '2026-12-05' }, NOW).adjusted).toBe(false)
    expect(parseAnalyticsParams({ from: '2026-01-01', to: '2027-01-01' }, NOW).adjusted).toBe(false)
  })
})

describe('parseAnalyticsParams — invalid input falls back (SC-1)', () => {
  const DEFAULT_FROM = '2026-11-22'
  const DEFAULT_TO = '2026-12-21'

  it.each([
    ['garbage from', { from: 'garbage', to: '2026-12-10' }],
    ['impossible date', { from: '2026-02-30', to: '2026-03-10' }],
    ['to before from', { from: '2026-12-10', to: '2026-12-01' }],
    ['range over 366 days', { from: '2026-01-01', to: '2027-01-02' }],
    ['only one bound', { from: '2026-12-01' }],
    ['array value', { from: ['2026-12-01', '2026-12-02'], to: '2026-12-10' }],
  ])('%s → default range, adjusted', (_label, raw) => {
    const r = parseAnalyticsParams(raw, NOW)
    expect(r).toMatchObject({ from: DEFAULT_FROM, to: DEFAULT_TO, adjusted: true })
  })

  it('unknown granularity → week, adjusted; the valid range is kept', () => {
    const r = parseAnalyticsParams({ from: '2026-12-01', to: '2026-12-10', granularity: 'year' }, NOW)
    expect(r).toMatchObject({ from: '2026-12-01', to: '2026-12-10', granularity: 'week', adjusted: true })
  })
})
