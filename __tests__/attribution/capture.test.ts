import { describe, it, expect } from 'vitest'
import {
  attributionCookieFor,
  buildAttributionFromRequest,
  parseAttribution,
  readAttribution,
  serializeAttribution,
} from '@/lib/attribution/capture'
import { ATTRIBUTION_COOKIE_MAX_LENGTH, ATTRIBUTION_COOKIE_NAME } from '@/lib/attribution/constants'

const HOST = 'birdwatching.moscow'
const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

const build = (query: string, referer: string | null = null, requestHost = HOST) =>
  buildAttributionFromRequest({ searchParams: new URLSearchParams(query), referer, requestHost })

/** Decision for a whole request: the cookie value to set, or null. */
const decide = (
  path: string,
  headers: Record<string, string> = {},
  method = 'GET',
) => attributionCookieFor({
  method,
  url: new URL(`https://${HOST}${path}`),
  headers: new Headers({ 'user-agent': CHROME, ...headers }),
})

const cookieHeader = (value: string) => `${ATTRIBUTION_COOKIE_NAME}=${encodeURIComponent(value)}`

describe('buildAttributionFromRequest (SC-1, SC-2, SC-5, SC-10)', () => {
  it('reads and sanitises the three UTM params', () => {
    expect(build('utm_source=Telegram&utm_medium=Post&utm_campaign=Spring-2027')).toEqual({
      source: 'telegram', medium: 'post', campaign: 'spring-2027', referrerHost: null,
    })
  })

  it('stores only the host of a foreign Referer', () => {
    expect(build('', 'https://t.me/somechannel/123?x=1')).toEqual({
      source: null, medium: null, campaign: null, referrerHost: 't.me',
    })
  })

  it('UTM plus a foreign referrer keeps both', () => {
    expect(build('utm_source=vk', 'https://vk.com/wall-1')).toMatchObject({ source: 'vk', referrerHost: 'vk.com' })
  })

  it('utm_medium alone is kept as medium only', () => {
    expect(build('utm_medium=post')).toEqual({ source: null, medium: 'post', campaign: null, referrerHost: null })
  })

  it('a repeated key uses the first value', () => {
    expect(build('utm_source=a&utm_source=b')?.source).toBe('a')
  })

  it('nothing usable → null', () => {
    expect(build('')).toBeNull()
    expect(build('utm_source=a%20b&gclid=123&yclid=9')).toBeNull()
  })
})

describe('own host, payment provider and bad referrers (SC-4)', () => {
  it.each([
    ['own host', 'https://birdwatching.moscow/walks'],
    ['own host with www', 'https://www.birdwatching.moscow/'],
    ['own subdomain', 'https://staging.birdwatching.moscow/'],
    ['ЮKassa', 'https://yookassa.ru/checkout/x'],
    ['ЮKassa subdomain', 'https://checkout.yookassa.ru/'],
    ['ЮMoney', 'https://yoomoney.ru/'],
    ['empty', ''],
    ['unparseable', 'not a url'],
    ['non-http', 'android-app://org.telegram.messenger/'],
  ])('%s is not a referrer', (_label, referer) => {
    expect(build('', referer)).toBeNull()
  })

  it('a request to www.<host> treats <host> as own', () => {
    expect(build('', 'https://birdwatching.moscow/', `www.${HOST}`)).toBeNull()
  })
})

describe('serialize / parse (SC-3, SC-10, SC-13)', () => {
  it('round-trips and omits null fields', () => {
    const a = { source: 'telegram', medium: 'post', campaign: null, referrerHost: 't.me' }
    const value = serializeAttribution(a)
    expect(value).not.toContain('campaign')
    expect(parseAttribution(value)).toEqual(a)
  })

  it('stays within the cookie length cap for huge inputs', () => {
    const huge = 'x'.repeat(10_000)
    const a = build(`utm_source=${huge}&utm_medium=${huge}&utm_campaign=${huge}`, `https://${'a'.repeat(90)}.ru/`)
    expect(a).not.toBeNull()
    expect(serializeAttribution(a!).length).toBeLessThanOrEqual(ATTRIBUTION_COOKIE_MAX_LENGTH)
  })

  it.each([[''], ['x=1&y=2'], ['s=a%20b'], ['%E0%A4%A']])('%j has no valid field → null', (value) => {
    expect(parseAttribution(value)).toBeNull()
  })

  it('re-sanitises on read: s=UPPER&m=a b → source "upper", medium null', () => {
    expect(parseAttribution('s=UPPER&m=a b')).toEqual({ source: 'upper', medium: null, campaign: null, referrerHost: null })
  })
})

describe('readAttribution — checkout side, never throws (SC-12, SC-13)', () => {
  const NONE = { source: null, medium: null, campaign: null, referrerHost: null }

  it('reads bw_src out of a full Cookie header', () => {
    const header = `a=1; ${cookieHeader('s=telegram&r=t.me')}; b=2`
    expect(readAttribution(header)).toEqual({ ...NONE, source: 'telegram', referrerHost: 't.me' })
  })

  it.each([
    ['no header', null],
    ['no bw_src', 'a=1; b=2'],
    ['bad encoding', 'bw_src=%'],
    ['bad encoding 2', 'bw_src=%E0%A4%A'],
    ['oversized', cookieHeader(`s=${'a'.repeat(5000)}`)],
    ['hostile', 'bw_src=s=<script>'],
  ])('%s → all null', (_label, header) => {
    expect(readAttribution(header)).toEqual(NONE)
  })

  it('never throws on arbitrary strings', () => {
    for (const junk of ['bw_src', 'bw_src=', ';;;', 'bw_src=%%%%', '\u0000', 'bw_src=s=%F0%9F']) {
      expect(() => readAttribution(junk)).not.toThrow()
    }
  })
})

describe('attributionCookieFor — whether to write (SC-1, SC-3, SC-6, SC-6a)', () => {
  it('a UTM visit without a cookie gets a value', () => {
    expect(parseAttribution(decide('/?utm_source=telegram') ?? '')).toMatchObject({ source: 'telegram' })
  })

  it('first touch wins: a valid existing cookie is never rewritten', () => {
    expect(decide('/?utm_source=vk', { cookie: cookieHeader('s=telegram'), referer: 'https://vk.com/' })).toBeNull()
  })

  it.each([
    ['undecodable', 'bw_src=%E0%A4%A'],
    ['empty', 'bw_src='],
    ['only unknown keys', cookieHeader('x=1')],
  ])('an existing %s cookie counts as absent and is replaced', (_label, cookie) => {
    expect(decide('/?utm_source=vk', { cookie })).not.toBeNull()
  })

  it.each([
    ['POST', '/?utm_source=vk', {}, 'POST'],
    ['HEAD', '/?utm_source=vk', {}, 'HEAD'],
    ['admin path', '/admin/walks?utm_source=vk', {}, 'GET'],
    ['image', '/images/a.jpg?utm_source=vk', {}, 'GET'],
    ['robots.txt', '/robots.txt?utm_source=vk', {}, 'GET'],
    ['sitemap.xml', '/sitemap.xml?utm_source=vk', {}, 'GET'],
    ['router prefetch', '/?utm_source=vk', { 'next-router-prefetch': '1' }, 'GET'],
    ['Purpose: prefetch', '/?utm_source=vk', { purpose: 'prefetch' }, 'GET'],
    ['Sec-Purpose: prefetch', '/?utm_source=vk', { 'sec-purpose': 'prefetch;prerender' }, 'GET'],
    ['RSC header', '/?utm_source=vk', { rsc: '1' }, 'GET'],
    ['_rsc param', '/?utm_source=vk&_rsc=abc', {}, 'GET'],
  ])('no cookie for %s', (_label, path, headers, method) => {
    expect(decide(path, headers as Record<string, string>, method)).toBeNull()
  })

  it.each([
    ['Googlebot', 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'],
    ['TelegramBot', 'TelegramBot (like TwitterBot)'],
    ['facebookexternalhit', 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)'],
    ['YandexBot', 'Mozilla/5.0 (compatible; YandexBot/3.0; +http://yandex.com/bots)'],
    ['YandexMetrika', 'Mozilla/5.0 (compatible; YandexMetrika/2.0; +http://yandex.com/bots yabs01)'],
    ['missing UA', ''],
  ])('no cookie for bot %s', (_label, ua) => {
    expect(decide('/?utm_source=vk', { 'user-agent': ua })).toBeNull()
  })

  it.each([
    ['Yandex Browser', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 YaBrowser/24.12.0.0 Safari/537.36'],
    ['Yandex app', 'Mozilla/5.0 (Linux; Android 14; SM-A546B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 YaApp_Android/24.120 YaSearchBrowser/24.120 BroPP/1.0 SA/3 Mobile Safari/537.36'],
    ['desktop Chrome', CHROME],
    ['iOS Safari', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'],
    ['Telegram in-app (Android)', 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 Telegram-Android/11.5.3 (Google Pixel 8; Android 14; SDK 34; HIGH)'],
  ])('real browser %s is captured (SC-6a)', (_label, ua) => {
    expect(decide('/?utm_source=vk', { 'user-agent': ua })).not.toBeNull()
  })

  it('no UTM and no foreign referrer → nothing to write', () => {
    expect(decide('/walks', { referer: `https://${HOST}/` })).toBeNull()
  })
})
