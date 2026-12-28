import { describe, it, expect, vi, beforeEach } from 'vitest'

const { authMock, log } = vi.hoisted(() => ({
  authMock: vi.fn(),
  log: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

vi.mock('@/lib/auth', () => ({ auth: authMock }))
vi.mock('@/lib/appLogger', () => ({ createAppLogger: () => log }))

import { POST } from '@/app/api/client-errors/route'

const URL = 'http://localhost:3000/api/client-errors'
const APP_ORIGIN = 'http://localhost:3000'
const SESSION = { user: { id: 'user-42', email: 'buyer@example.com' } }

let ipCounter = 0
const freshIp = () => `198.51.100.${++ipCounter % 250}`

const post = (body: unknown, headers: Record<string, string> = {}, ip = freshIp()) =>
  POST(new Request(URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-real-ip': ip, ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  }))

const records = () => [...log.error.mock.calls, ...log.warn.mock.calls]
const recordJson = () => JSON.stringify(records())
const widgetBody = { page: 'checkout', source: 'checkout-widget', message: 'widget_error' }

beforeEach(() => {
  vi.clearAllMocks()
  authMock.mockResolvedValue(SESSION)
})

describe('client-errors — level (SC-A1, SC-A2, SC-A10)', () => {
  it('logs an authenticated checkout-widget failure at error with a stable message, 204 empty', async () => {
    const res = await post(widgetBody)
    expect(res.status).toBe(204)
    expect(await res.text()).toBe('')
    expect(log.error).toHaveBeenCalledTimes(1)
    expect(log.error.mock.calls[0][0]).toBe('checkout widget failed')
    expect(log.warn).not.toHaveBeenCalled()
  })

  it('logs the same report without a session at warn as «client error on checkout»', async () => {
    authMock.mockResolvedValue(null)
    const res = await post(widgetBody)
    expect(res.status).toBe(204)
    expect(log.error).not.toHaveBeenCalled()
    expect(log.warn).toHaveBeenCalledWith('client error on checkout', expect.objectContaining({ source: 'checkout-widget' }))
  })

  it.each([['window-error'], ['unhandled-rejection'], ['login-flow']])('%s is always warn, even with a session', async (source) => {
    await post({ page: 'login', source, message: 'boom' })
    expect(log.error).not.toHaveBeenCalled()
    expect(log.warn).toHaveBeenCalledWith('client error on login', expect.objectContaining({ page: 'login', source }))
  })

  it('anonymous login-page report is accepted (no auth needed)', async () => {
    authMock.mockResolvedValue(null)
    const res = await post({ page: 'login', source: 'window-error', message: 'boom' })
    expect(res.status).toBe(204)
    expect(log.warn).toHaveBeenCalledTimes(1)
  })
})

describe('client-errors — schema (SC-A3)', () => {
  it.each([
    [{ page: 'admin', source: 'window-error' }],
    [{ page: 'login', source: 'server' }],
    [{ page: 'login', source: 'window-error', extra: 'x' }],
    [{ source: 'window-error' }],
    ['not json'],
  ])('drops %j with 204 and no log', async (body) => {
    const res = await post(body)
    expect(res.status).toBe(204)
    expect(records()).toHaveLength(0)
  })

  it('ignores a level field from the client (strict schema drops the report)', async () => {
    authMock.mockResolvedValue(null)
    await post({ ...widgetBody, level: 'error' })
    expect(log.error).not.toHaveBeenCalled()
  })
})

describe('client-errors — size (SC-A4)', () => {
  it('rejects a body over 4 KB with 413 and logs nothing', async () => {
    const res = await post({ ...widgetBody, stack: 'x'.repeat(5000) })
    expect(res.status).toBe(413)
    expect(await res.text()).toBe('')
    expect(records()).toHaveLength(0)
  })

  it('truncates message to 300, stack to 2000 and detail to 100 chars', async () => {
    await post({ ...widgetBody, message: 'm'.repeat(400), stack: 's'.repeat(2500), detail: 'd'.repeat(150) })
    const ctx = log.error.mock.calls[0][1] as Record<string, string>
    expect(ctx.errorMessage).toHaveLength(300)
    expect(ctx.stack).toHaveLength(2000)
    expect(ctx.detail).toHaveLength(100)
  })
})

describe('client-errors — privacy (SC-A5, SC-A6)', () => {
  it('redacts emails, digit runs, UUIDs, query strings and hashes', async () => {
    const dirty = 'fail for a@b.ru code 482915 at https://x.ru/p?token=SECRET#h order 3f2b8c1e-aaaa-bbbb-cccc-1234567890ab'
    await post({ ...widgetBody, message: dirty, stack: dirty })
    const json = recordJson()
    for (const fragment of ['a@b.ru', '482915', 'token=', 'SECRET', '#h', '3f2b8c1e', '1234567890ab']) {
      expect(json).not.toContain(fragment)
    }
    const ctx = log.error.mock.calls[0][1] as Record<string, string>
    expect(ctx.errorMessage).toContain('[email]')
    expect(ctx.errorMessage).toContain('[n]')
    expect(ctx.errorMessage).toContain('[id]')
    expect(ctx.errorMessage).toContain('https://x.ru/p')
  })

  it('logs a valid support reference', async () => {
    await post({ ...widgetBody, errorRef: 'BW-1A2B' })
    expect(log.error.mock.calls[0][1]).toMatchObject({ errorRef: 'BW-1A2B' })
  })

  it.each([['bw-1a2b'], ['BW-12345'], ['a@b.ru']])('drops an invalid errorRef %s', async (errorRef) => {
    await post({ ...widgetBody, errorRef })
    expect(records()).toHaveLength(1)
    expect(records()[0][1]).not.toHaveProperty('errorRef')
    expect(recordJson()).not.toContain(errorRef)
  })

  it('never logs cookies, auth, referer, url, ip or the user', async () => {
    await post(widgetBody, {
      cookie: 'session=COOKIE123',
      authorization: 'Bearer BEARER123',
      referer: 'http://localhost:3000/walks/x?email=ref@b.ru',
      'user-agent': 'Mozilla/5.0 Test',
    }, '203.0.113.9')
    const json = recordJson()
    for (const secret of ['COOKIE123', 'BEARER123', 'ref@b.ru', '203.0.113.9', 'user-42', 'buyer@example.com', '/api/client-errors']) {
      expect(json).not.toContain(secret)
    }
    expect(log.error.mock.calls[0][1]).toMatchObject({ userAgent: 'Mozilla/5.0 Test' })
  })

  it('caps userAgent at 200 chars', async () => {
    await post(widgetBody, { 'user-agent': 'u'.repeat(300) })
    expect((log.error.mock.calls[0][1] as Record<string, string>).userAgent).toHaveLength(200)
  })
})

describe('client-errors — rate limit (SC-A7)', () => {
  it('the 6th request in a minute from one IP gets 429 with Retry-After and is not logged', async () => {
    const ip = '192.0.2.77'
    for (let i = 0; i < 5; i++) expect((await post(widgetBody, {}, ip)).status).toBe(204)
    const res = await post(widgetBody, {}, ip)
    expect(res.status).toBe(429)
    expect(res.headers.get('Retry-After')).toBeTruthy()
    expect(log.error).toHaveBeenCalledTimes(5)
    expect(await res.text()).not.toContain('widget_error')
  })
})

describe('client-errors — origin (SC-A8)', () => {
  it('drops a report from another origin with 204', async () => {
    const res = await post(widgetBody, { origin: 'https://evil.example' })
    expect(res.status).toBe(204)
    expect(records()).toHaveLength(0)
  })

  it('accepts the app origin and a missing Origin', async () => {
    await post(widgetBody, { origin: APP_ORIGIN })
    await post(widgetBody)
    expect(log.error).toHaveBeenCalledTimes(2)
  })
})

describe('client-errors — never fails (SC-A9)', () => {
  it('returns 204 when the logger throws', async () => {
    log.error.mockImplementationOnce(() => { throw new Error('sink broken') })
    const res = await post(widgetBody)
    expect(res.status).toBe(204)
    expect(await res.text()).toBe('')
  })

  it('returns 204 when auth() throws, logging at warn', async () => {
    authMock.mockRejectedValue(new Error('bad cookie'))
    const res = await post(widgetBody)
    expect(res.status).toBe(204)
    expect(log.error).not.toHaveBeenCalled()
  })
})
