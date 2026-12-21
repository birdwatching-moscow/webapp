import { describe, it, expect } from 'vitest'
import { MANUAL_SECTIONS } from '@/lib/admin/manualContent'
import { ATTRIBUTION_COOKIE_DAYS } from '@/lib/attribution/constants'

const text = (id: string) => JSON.stringify(MANUAL_SECTIONS.find(s => s.id === id) ?? null)

describe('manual — visitors and conversion (SC-18)', () => {
  it.each(['analytics', 'utm-guide'])('«%s» explains «Посетителей» and «Конверсия»', (id) => {
    expect(text(id)).toContain('Посетителей')
    expect(text(id)).toContain('Конверсия')
  })

  it('utm-guide: once per person per N days, other device and cookies off, unmarked visitors not counted, over 100%', () => {
    const t = text('utm-guide')
    expect(t).toMatch(new RegExp(`один раз за ${ATTRIBUTION_COOKIE_DAYS} дней`))
    expect(t).toMatch(/другом устройстве/)
    expect(t).toMatch(/cookie/i)
    expect(t).toMatch(/без метки.{0,80}не считаются/i)
    expect(t).toMatch(/больше 100%/)
  })

  it('the outdated sentence is gone', () => {
    expect(text('utm-guide')).not.toMatch(/Метки не покажут, сколько человек перешли/)
  })
})
