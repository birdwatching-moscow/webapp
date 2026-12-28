import { describe, it, expect } from 'vitest'
import {
  sanitizeSource,
  sanitizeMedium,
  sanitizeCampaign,
  sanitizeReferrerHost,
} from '@/lib/attribution/sanitize'
import { FIELD_MAX_LENGTH } from '@/lib/attribution/constants'

describe('sanitizeSource / Medium / Campaign (SC-8)', () => {
  it('trims and lower-cases', () => {
    expect(sanitizeSource(' Telegram ')).toBe('telegram')
    expect(sanitizeMedium('Post')).toBe('post')
    expect(sanitizeCampaign('Spring-2027')).toBe('spring-2027')
  })

  it('keeps digits, "-", "_" and "."', () => {
    expect(sanitizeCampaign('birdid_vesna.2027-a')).toBe('birdid_vesna.2027-a')
  })

  it('truncates to the field maximum: source 40, medium 40, campaign 60', () => {
    expect(FIELD_MAX_LENGTH).toEqual({ source: 40, medium: 40, campaign: 60, referrerHost: 100 })
    expect(sanitizeSource('a'.repeat(41))).toBe('a'.repeat(40))
    expect(sanitizeMedium('b'.repeat(41))).toBe('b'.repeat(40))
    expect(sanitizeCampaign('c'.repeat(61))).toBe('c'.repeat(60))
  })

  it.each([
    ['an e-mail', 'ivan@mail.ru'],
    ['a space', 'a b'],
    ['a URL', 'https://x.ru'],
    ['Cyrillic', 'а-б'],
    ['percent-encoding', 'a%20b'],
    ['a slash', 'a/b'],
    ['a control character', 'a\u0007b'],
    ['an emoji', 'tg🐦'],
  ])('%s → null (discarded whole, not cleaned up)', (_label, value) => {
    expect(sanitizeSource(value)).toBeNull()
  })

  it.each([[''], ['   '], [undefined], [null], [42]])('%j → null', (value) => {
    expect(sanitizeSource(value)).toBeNull()
  })
})

describe('sanitizeReferrerHost (SC-9)', () => {
  it('lower-cases and drops a leading www.', () => {
    expect(sanitizeReferrerHost('www.T.Me')).toBe('t.me')
    expect(sanitizeReferrerHost('m.vk.com')).toBe('m.vk.com')
  })

  it.each([
    ['userinfo', 'user:pw@evil.ru'],
    ['a port', 'evil.ru:8080'],
    ['an IPv4 literal', '192.168.0.1'],
    ['an IPv6 literal', '[::1]'],
    ['a path', 'evil.ru/x'],
    ['a query', 'evil.ru?x=1'],
    ['too long (101)', `${'a'.repeat(98)}.ru`],
    ['empty', ''],
  ])('%s → null', (_label, value) => {
    expect(sanitizeReferrerHost(value)).toBeNull()
  })

  it('a 100-character host is kept', () => {
    const host = `${'a'.repeat(97)}.r`
    expect(host).toHaveLength(99)
    expect(sanitizeReferrerHost(`${host}u`)).toBe(`${host}u`)
  })
})
