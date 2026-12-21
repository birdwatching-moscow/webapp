import { describe, it, expect } from 'vitest'
import { MANUAL_SECTIONS } from '@/lib/admin/manualContent'

const analytics = () => MANUAL_SECTIONS.find(s => s.id === 'analytics')!

describe('manual — how fast walks sell out (SC-15)', () => {
  it('a «can» item explains the block and when to add a date', () => {
    const item = analytics().can.find(c => c.includes('Как быстро раскупают'))
    expect(item).toBeDefined()
    expect(item).toMatch(/за 7 и за 1 день/)
    expect(item).toMatch(/добавлять дату или места/)
  })

  it('the intro lists the new block', () => {
    expect(analytics().intro).toMatch(/как быстро раскупают прогулки/)
  })
})
