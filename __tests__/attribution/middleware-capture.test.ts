import { describe, it, expect, vi, afterEach } from 'vitest'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

vi.mock('@/lib/auth', () => ({
  auth: vi.fn().mockImplementation((handler: unknown) => handler),
}))

import middleware, { config } from '@/middleware'
import { parseAttribution } from '@/lib/attribution/capture'
import { ATTRIBUTION_COOKIE_MAX_AGE_SECONDS, ATTRIBUTION_COOKIE_NAME } from '@/lib/attribution/constants'

type FakeReq = {
  nextUrl: URL & { clone: () => URL }
  url: string
  method: string
  auth: { user: { id: string; role: string } } | null
  headers: Headers
}

const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const NINETY_DAYS = 90 * 24 * 60 * 60

const makeReq = (path: string, headers: Record<string, string> = {}, method = 'GET'): FakeReq => {
  const url = new URL(`https://birdwatching.moscow${path}`)
  return {
    nextUrl: Object.assign(url, { clone: () => new URL(url.toString()) }),
    url: url.toString(),
    method,
    auth: null,
    headers: new Headers({ 'user-agent': CHROME, ...headers }),
  }
}

const run = (req: FakeReq) => (middleware as unknown as (r: FakeReq) => Promise<Response>)(req)

const setCookie = (res: Response) => res.headers.get('set-cookie') ?? ''

/** The bw_src value from Set-Cookie, decoded. */
const cookieValue = (res: Response) => {
  const match = setCookie(res).match(new RegExp(`${ATTRIBUTION_COOKIE_NAME}=([^;]*)`))
  return match ? decodeURIComponent(match[1]) : null
}

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('middleware — attribution cookie (SC-1, SC-2)', () => {
  it('a UTM visit sets bw_src with the sanitised values and the agreed attributes', async () => {
    const res = await run(makeReq('/?utm_source=Telegram&utm_medium=Post&utm_campaign=Spring-2027'))
    expect(ATTRIBUTION_COOKIE_MAX_AGE_SECONDS).toBe(NINETY_DAYS)
    expect(parseAttribution(cookieValue(res) ?? '')).toEqual({
      source: 'telegram', medium: 'post', campaign: 'spring-2027', referrerHost: null,
    })
    const header = setCookie(res)
    expect(header).toMatch(/HttpOnly/i)
    expect(header).toMatch(/SameSite=lax/i)
    expect(header).toMatch(/Path=\//)
    expect(header).toContain(`Max-Age=${NINETY_DAYS}`)
    expect(header).not.toMatch(/Domain=/i)
    expect(header).not.toMatch(/Secure/i)
  })

  it('Secure is set in production', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    const res = await run(makeReq('/?utm_source=vk'))
    expect(setCookie(res)).toMatch(/Secure/i)
  })

  it('a foreign Referer stores only its host', async () => {
    const res = await run(makeReq('/', { referer: 'https://t.me/somechannel/123?x=1' }))
    const value = cookieValue(res) ?? ''
    expect(parseAttribution(value)).toMatchObject({ referrerHost: 't.me' })
    expect(value).not.toMatch(/somechannel|https|x=1/)
  })
})

describe('middleware — no cookie (SC-3, SC-6)', () => {
  it('first touch wins: an existing valid cookie gets no Set-Cookie', async () => {
    const res = await run(makeReq('/?utm_source=vk', {
      cookie: `${ATTRIBUTION_COOKIE_NAME}=${encodeURIComponent('s=telegram')}`,
      referer: 'https://vk.com/',
    }))
    expect(setCookie(res)).not.toContain(ATTRIBUTION_COOKIE_NAME)
  })

  it('a POST, a bot and the login-guard redirect set nothing', async () => {
    for (const req of [
      makeReq('/?utm_source=vk', {}, 'POST'),
      makeReq('/?utm_source=vk', { 'user-agent': 'Mozilla/5.0 (compatible; YandexBot/3.0; +http://yandex.com/bots)' }),
      makeReq('/profile?utm_source=vk'),
    ]) {
      expect(setCookie(await run(req))).not.toContain(ATTRIBUTION_COOKIE_NAME)
    }
  })

  it('the login-guard redirect is unchanged', async () => {
    const res = await run(makeReq('/profile?utm_source=vk'))
    expect(res.status).toBeGreaterThanOrEqual(300)
    expect(res.status).toBeLessThan(400)
    expect(res.headers.get('location')).toContain('/login')
  })
})

describe('middleware — CSP and config untouched (SC-7)', () => {
  it.each([
    ['captured', '/?utm_source=vk'],
    ['not captured', '/walks'],
  ])('%s request keeps the nonce CSP and forwards x-nonce', async (_label, path) => {
    const res = await run(makeReq(path))
    const csp = res.headers.get('content-security-policy') ?? ''
    const nonce = csp.match(/'nonce-([^']+)'/)?.[1]
    expect(nonce).toBeTruthy()
    expect(csp).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic'/)
    expect(res.headers.get('x-middleware-request-x-nonce')).toBe(nonce)
  })

  it('config keeps the nodejs runtime and the same matcher; the file is still middleware.ts', () => {
    expect(config.runtime).toBe('nodejs')
    expect(config.matcher).toEqual(['/((?!api|_next/static|_next/image|_next/webpack-hmr|favicon\\.ico).*)'])
    expect(existsSync(join(process.cwd(), 'middleware.ts'))).toBe(true)
    expect(existsSync(join(process.cwd(), 'proxy.ts'))).toBe(false)
  })
})
