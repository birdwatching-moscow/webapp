import { describe, it, expect } from 'vitest'
import { buildFilterLinks } from '@/lib/admin/analytics/filterLinks'
import { parseAnalyticsParams } from '@/lib/admin/analytics/range'

// 2026-12-21 13:00 MSK
const NOW = new Date('2026-12-21T10:00:00Z')
const TODAY = '2026-12-21'
const BASE = '/admin/analytics'

const links = (raw: Record<string, string>) => buildFilterLinks(parseAnalyticsParams(raw, NOW), TODAY)

describe('buildFilterLinks — period presets (SC-23)', () => {
  it('offers 7 / 30 / 90 days, 12 months and all time, ending today, keeping the step', () => {
    const { periods } = links({ granularity: 'month' })
    expect(periods.map(p => [p.label, p.href])).toEqual([
      ['7 дней', `${BASE}?from=2026-12-15&to=2026-12-21&granularity=month`],
      ['30 дней', `${BASE}?from=2026-11-22&to=2026-12-21&granularity=month`],
      ['90 дней', `${BASE}?from=2026-09-23&to=2026-12-21&granularity=month`],
      ['12 месяцев', `${BASE}?from=2025-12-22&to=2026-12-21&granularity=month`],
      ['Всё время', `${BASE}?period=all`],
    ])
  })

  it('the default page (last 30 days) marks «30 дней» as current, nothing else', () => {
    const { periods, isCustom } = links({})
    expect(periods.filter(p => p.current).map(p => p.label)).toEqual(['30 дней'])
    expect(isCustom).toBe(false)
  })

  it('all time marks «Всё время» as current', () => {
    const { periods, isCustom } = links({ period: 'all' })
    expect(periods.filter(p => p.current).map(p => p.label)).toEqual(['Всё время'])
    expect(isCustom).toBe(false)
  })

  it('dates matching no preset → no preset current, isCustom', () => {
    const { periods, isCustom } = links({ from: '2026-12-01', to: '2026-12-31' })
    expect(periods.some(p => p.current)).toBe(false)
    expect(isCustom).toBe(true)
  })

  it('a 30-day range that does not end today is custom', () => {
    expect(links({ from: '2026-11-01', to: '2026-11-30' }).isCustom).toBe(true)
  })
})

describe('buildFilterLinks — step (SC-23)', () => {
  it('week / month links keep the current dates; the current step is marked', () => {
    const { steps } = links({ from: '2026-12-01', to: '2026-12-31', granularity: 'week' })
    expect(steps).toEqual([
      { label: 'По неделям', href: `${BASE}?from=2026-12-01&to=2026-12-31&granularity=week`, current: true },
      { label: 'По месяцам', href: `${BASE}?from=2026-12-01&to=2026-12-31&granularity=month`, current: false },
    ])
  })

  it('in all-time mode the step links stay in all time', () => {
    const { steps } = links({ period: 'all' })
    expect(steps).toEqual([
      { label: 'По неделям', href: `${BASE}?period=all&granularity=week`, current: false },
      { label: 'По месяцам', href: `${BASE}?period=all&granularity=month`, current: true },
    ])
  })
})
