import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { MANUAL_SECTIONS } from '@/lib/admin/manualContent'
import { ATTRIBUTION_COOKIE_DAYS, ATTRIBUTION_COOKIE_MAX_AGE_SECONDS, UTM_SOURCE_NAMES } from '@/lib/attribution/constants'

const SECONDS_PER_DAY = 24 * 60 * 60
const section = () => MANUAL_SECTIONS.find(s => s.id === 'utm-guide')
const text = () => JSON.stringify(section())

const GUIDE = readFileSync(join(process.cwd(), 'dev', 'specs', 'order-source-tracking', 'admin-utm-guide.md'), 'utf8')
  .replace(/\*\*/g, '')

describe('manual — «Как ставить UTM-метки» (SC-23)', () => {
  it('exists with intro, steps and restrictions', () => {
    const s = section()
    expect(s?.title).toBe('Как ставить UTM-метки')
    expect(s?.intro.trim()).not.toBe('')
    expect(s?.steps.length).toBeGreaterThan(0)
    expect(s?.restrictions.length).toBeGreaterThan(0)
  })
})

describe('manual — UTM rules (SC-24)', () => {
  it('(a) lower-case latin, digits and hyphen; anything else is not counted', () => {
    expect(text()).toMatch(/латинские строчные буквы, цифры и дефис/i)
    expect(text()).toMatch(/не засчитает/i)
  })

  it('(b) lists every source name and says plain «yandex» means search', () => {
    expect(UTM_SOURCE_NAMES).toEqual(['telegram', 'vk', 'podcast', 'email', 'yandex-ads', 'partner-…', 'offline'])
    for (const name of UTM_SOURCE_NAMES) expect(text()).toContain(name)
    expect(text()).toMatch(/yandex.{0,40}поиск/i)
  })

  it('(c) the first visit counts', () => {
    expect(text()).toMatch(/первый переход/i)
  })

  it('(d) the remembered days come from the cookie constant', () => {
    expect(ATTRIBUTION_COOKIE_DAYS).toBe(ATTRIBUTION_COOKIE_MAX_AGE_SECONDS / SECONDS_PER_DAY)
    expect(text()).toContain(`${ATTRIBUTION_COOKIE_DAYS} дней`)
    const source = readFileSync(join(process.cwd(), 'lib', 'admin', 'manualContent.ts'), 'utf8')
    expect(source).toContain('ATTRIBUTION_COOKIE_DAYS')
  })

  it('(e) has an example link with all three marks', () => {
    expect(text()).toMatch(/https:\/\/birdwatching\.moscow\/[^"\s]*\?utm_source=[a-z-]+&utm_medium=[a-z-]+&utm_campaign=[a-z0-9-]+/)
  })

  it('(f) forbids personal data in marks', () => {
    expect(text()).toMatch(/личных данных/i)
    expect(text()).toMatch(/e-mail/i)
    expect(text()).toMatch(/телефон/i)
  })
})

describe('manual matches the guide draft (SC-25)', () => {
  const KEY_PHRASES = [
    'латинские строчные буквы, цифры и дефис',
    'не засчитает',
    'первый переход',
    'Никаких личных данных в метках',
    'utm_source=telegram&utm_medium=post&utm_campaign=dekabr-progulki',
    'yandex-ads',
  ]

  it.each(KEY_PHRASES)('«%s» is in both the guide and the manual', (phrase) => {
    expect(GUIDE).toContain(phrase)
    expect(text()).toContain(phrase)
  })
})
