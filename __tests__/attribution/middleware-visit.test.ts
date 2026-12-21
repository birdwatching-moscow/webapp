import { describe, it, expect, vi, beforeEach } from 'vitest'

const { recordVisitMock } = vi.hoisted(() => ({ recordVisitMock: vi.fn() }))

vi.mock('@/lib/auth', () => ({
  auth: vi.fn().mockImplementation((handler: unknown) => handler),
}))
vi.mock('@/lib/attribution/visits', () => ({ recordVisit: recordVisitMock }))

import middleware from '@/middleware'
import { ATTRIBUTION_COOKIE_NAME } from '@/lib/attribution/constants'

type FakeReq = {
  nextUrl: URL & { clone: () => URL }
  url: string
  method: string
  auth: null
  headers: Headers
}

const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const IP = '203.0.113.5'

const makeReq = (path: string, headers: Record<string, string> = {}, method = 'GET'): FakeReq => {
  const url = new URL(`https://birdwatching.moscow${path}`)
  return {
    nextUrl: Object.assign(url, { clone: () => new URL(url.toString()) }),
    url: url.toString(),
    method,
    auth: null,
    headers: new Headers({ 'user-agent': CHROME, 'x-real-ip': IP, ...headers }),
  }
}

const run = (req: FakeReq) => (middleware as unknown as (r: FakeReq) => Promise<Response>)(req)

/** What a client sees, minus the per-request nonce. */
const snapshot = (res: Response) => ({
  status: res.status,
  cookie: res.headers.get('set-cookie'),
  csp: (res.headers.get('content-security-policy') ?? '').replace(/'nonce-[^']+'/, "'nonce-X'"),
  hasNonce: Boolean(res.headers.get('x-middleware-request-x-nonce')),
})

beforeEach(() => {
  vi.clearAllMocks()
  recordVisitMock.mockResolvedValue(undefined)
})

describe('middleware counts a visit exactly when it writes bw_src (SC-1)', () => {
  it('a new UTM visitor → one recordVisit with the sanitised fields and the client IP', async () => {
    await run(makeReq('/?utm_source=Telegram&utm_campaign=Spring'))
    expect(recordVisitMock).toHaveBeenCalledTimes(1)
    expect(recordVisitMock).toHaveBeenCalledWith(
      { source: 'telegram', medium: null, campaign: 'spring', referrerHost: null },
      IP,
    )
  })

  it('a foreign referrer alone is a visitor too', async () => {
    await run(makeReq('/', { referer: 'https://t.me/channel/1' }))
    expect(recordVisitMock).toHaveBeenCalledWith(expect.objectContaining({ referrerHost: 't.me' }), IP)
  })

  it.each([
    ['POST', makeReq('/?utm_source=vk', {}, 'POST')],
    ['admin path', makeReq('/admin/analytics?utm_source=vk')],
    ['asset', makeReq('/images/a.jpg?utm_source=vk')],
    ['prefetch', makeReq('/?utm_source=vk', { 'next-router-prefetch': '1' })],
    ['RSC', makeReq('/?utm_source=vk', { rsc: '1' })],
    ['bot', makeReq('/?utm_source=vk', { 'user-agent': 'Mozilla/5.0 (compatible; YandexBot/3.0)' })],
    ['existing valid cookie', makeReq('/?utm_source=vk', { cookie: `${ATTRIBUTION_COOKIE_NAME}=s%3Dtelegram` })],
    ['no mark, no foreign referrer', makeReq('/walks')],
    ['login redirect', makeReq('/profile?utm_source=vk')],
  ])('%s → not counted', async (_label, req) => {
    await run(req)
    expect(recordVisitMock).not.toHaveBeenCalled()
  })
})

describe('the count never changes the response (SC-4)', () => {
  const baseline = async () => {
    recordVisitMock.mockResolvedValue(undefined)
    return snapshot(await run(makeReq('/?utm_source=vk')))
  }

  it.each([
    ['rejects', () => recordVisitMock.mockRejectedValue(new Error('db down'))],
    ['throws synchronously', () => recordVisitMock.mockImplementation(() => { throw new Error('boom') })],
    ['never resolves', () => recordVisitMock.mockReturnValue(new Promise(() => {}))],
  ])('write %s → same status, Set-Cookie, CSP and nonce', async (_label, arrange) => {
    const expected = await baseline()
    arrange()
    const res = await run(makeReq('/?utm_source=vk'))
    expect(snapshot(res)).toEqual(expected)
    expect(expected.cookie).toContain(ATTRIBUTION_COOKIE_NAME)
    expect(expected.hasNonce).toBe(true)
  })
})
