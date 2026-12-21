import { describe, it, expect } from 'vitest'
import { formatPercent, formatBucketLabel, formatDays, formatRangeLabel, NO_VALUE } from '@/lib/admin/analytics/format'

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

  it('formatRangeLabel: one year shown once; different years on both ends (SC-21)', () => {
    expect(formatRangeLabel('2026-12-01', '2026-12-31')).toBe('1 дек – 31 дек 2026')
    expect(formatRangeLabel('2025-12-01', '2026-01-31')).toBe('1 дек 2025 – 31 янв 2026')
    expect(formatRangeLabel('2026-05-04', '2026-05-04')).toBe('4 мая – 4 мая 2026')
  })
})
