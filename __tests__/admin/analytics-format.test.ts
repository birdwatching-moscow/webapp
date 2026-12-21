import { describe, it, expect } from 'vitest'
import { formatPercent, formatBucketLabel, formatDays, NO_VALUE } from '@/lib/admin/analytics/format'

describe('analytics format', () => {
  it('formatPercent rounds to a whole percent; null → «—»', () => {
    expect(NO_VALUE).toBe('—')
    expect(formatPercent(0.4)).toBe('40%')
    expect(formatPercent(2 / 3)).toBe('67%')
    expect(formatPercent(1.2)).toBe('120%')
    expect(formatPercent(null)).toBe('—')
  })

  it('formatPercent never prints NaN or Infinity', () => {
    expect(formatPercent(Number.NaN)).toBe('—')
    expect(formatPercent(Number.POSITIVE_INFINITY)).toBe('—')
  })

  it('formatBucketLabel: week → «нед. 28 дек», month → «янв 2027»', () => {
    expect(formatBucketLabel('2026-12-28', 'week')).toBe('нед. 28 дек')
    expect(formatBucketLabel('2027-01-01', 'month')).toBe('янв 2027')
    expect(formatBucketLabel('2026-05-04', 'week')).toBe('нед. 4 мая')
  })

  it('formatDays: number → «N дн.», null → «—»', () => {
    expect(formatDays(4)).toBe('4 дн.')
    expect(formatDays(0)).toBe('0 дн.')
    expect(formatDays(null)).toBe('—')
  })
})
