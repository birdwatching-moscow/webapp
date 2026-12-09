import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { LogRecord } from '@/lib/logger'

const record = (overrides: Partial<LogRecord> = {}): LogRecord => ({
  time: '2026-12-09T22:00:00.000Z',
  level: 'warn',
  scope: 'cron:walk-reminders',
  msg: 'unauthorized walk reminders call',
  ...overrides,
} as LogRecord)

const fetchMock = vi.fn()
const flush = () => new Promise(resolve => setTimeout(resolve, 0))

async function loadSink() {
  vi.resetModules()
  const { createLogtailSink } = await import('@/lib/logtailSink')
  return createLogtailSink()
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockReset()
  fetchMock.mockResolvedValue(new Response(null, { status: 202 }))
  process.env.LOGTAIL_TOKEN = 'source-token'
  process.env.LOGTAIL_INGESTING_HOST = 's123.eu-nbg-2.betterstackdata.com'
  process.env.APP_ENV = 'staging'
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  delete process.env.LOGTAIL_TOKEN
  delete process.env.LOGTAIL_INGESTING_HOST
  delete process.env.APP_ENV
})

describe('createLogtailSink — configuration', () => {
  it('is disabled without LOGTAIL_TOKEN', async () => {
    delete process.env.LOGTAIL_TOKEN
    expect(await loadSink()).toBeNull()
  })

  it('is disabled with a warning naming the variable when LOGTAIL_INGESTING_HOST is missing', async () => {
    delete process.env.LOGTAIL_INGESTING_HOST
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(await loadSink()).toBeNull()
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('LOGTAIL_INGESTING_HOST'))
  })
})

describe('createLogtailSink — sending', () => {
  it('POSTs to the source ingesting host with the bearer token', async () => {
    const sink = await loadSink()
    sink!(record(), '')
    await flush()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://s123.eu-nbg-2.betterstackdata.com')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer source-token')
  })

  it.each([
    'https://s123.eu-nbg-2.betterstackdata.com',
    'https://s123.eu-nbg-2.betterstackdata.com/',
    ' s123.eu-nbg-2.betterstackdata.com ',
  ])('accepts the host written as %j', async (host) => {
    process.env.LOGTAIL_INGESTING_HOST = host
    const sink = await loadSink()
    sink!(record(), '')
    await flush()
    expect(fetchMock.mock.calls[0][0]).toBe('https://s123.eu-nbg-2.betterstackdata.com')
  })

  it('sends dt, level, message, scope, environment and the record context', async () => {
    const sink = await loadSink()
    sink!(record({ hasAuthHeader: true } as Partial<LogRecord>), '')
    await flush()
    const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string)
    expect(body).toEqual({
      dt: '2026-12-09T22:00:00.000Z',
      level: 'warn',
      message: 'unauthorized walk reminders call',
      scope: 'cron:walk-reminders',
      environment: 'staging',
      hasAuthHeader: true,
    })
  })
})

describe('createLogtailSink — rejected sends are reported, not swallowed', () => {
  it('a non-2xx response is written to the server log with the status (never the token)', async () => {
    fetchMock.mockResolvedValue(new Response('Unauthorized', { status: 401 }))
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const sink = await loadSink()
    sink!(record(), '')
    await flush()
    expect(error).toHaveBeenCalledTimes(1)
    expect(String(error.mock.calls[0][0])).toContain('401')
    expect(JSON.stringify(error.mock.calls)).not.toContain('source-token')
  })

  it('a network error is reported and does not throw', async () => {
    fetchMock.mockRejectedValue(new Error('ECONNREFUSED'))
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const sink = await loadSink()
    expect(() => sink!(record(), '')).not.toThrow()
    await flush()
    expect(error).toHaveBeenCalledTimes(1)
  })

  it('repeated failures are reported once per 5 minutes, not once per log line', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 401 }))
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const sink = await loadSink()
    for (let i = 0; i < 5; i++) sink!(record(), '')
    await flush()
    expect(error).toHaveBeenCalledTimes(1)
  })
})
