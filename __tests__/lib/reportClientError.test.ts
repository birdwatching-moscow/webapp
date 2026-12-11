import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const fetchMock = vi.fn()

/** Fresh module so the per-page-load dedupe state starts empty. */
async function load() {
  vi.resetModules()
  return (await import('@/lib/api/reportClientError')).reportClientError
}

const sentBodies = () => fetchMock.mock.calls.map(([, init]) => JSON.parse((init as RequestInit).body as string))

beforeEach(() => {
  fetchMock.mockReset()
  fetchMock.mockResolvedValue(new Response(null, { status: 204 }))
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('reportClientError — request', () => {
  it('POSTs JSON to /api/client-errors with keepalive', async () => {
    const report = await load()
    report({ page: 'checkout', source: 'checkout-widget', message: 'widget_error', errorRef: 'BW-1A2B', detail: 'widget_error' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('/api/client-errors')
    expect(init).toMatchObject({ method: 'POST', keepalive: true })
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json')
    expect(sentBodies()[0]).toEqual({
      page: 'checkout', source: 'checkout-widget', message: 'widget_error', errorRef: 'BW-1A2B', detail: 'widget_error',
    })
  })
})

describe('reportClientError — dedupe and cap (SC-A11)', () => {
  it('sends the same source + message once per page load', async () => {
    const report = await load()
    report({ page: 'login', source: 'window-error', message: 'boom' })
    report({ page: 'login', source: 'window-error', message: 'boom' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('treats messages equal in their first 100 chars as the same', async () => {
    const report = await load()
    const prefix = 'x'.repeat(100)
    report({ page: 'login', source: 'window-error', message: `${prefix}A` })
    report({ page: 'login', source: 'window-error', message: `${prefix}B` })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('sends the same message from a different source', async () => {
    const report = await load()
    report({ page: 'login', source: 'window-error', message: 'boom' })
    report({ page: 'login', source: 'login-flow', message: 'boom' })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('sends at most 3 reports per page load', async () => {
    const report = await load()
    for (let i = 0; i < 6; i++) report({ page: 'login', source: 'window-error', message: `boom ${i}` })
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })
})

describe('reportClientError — never breaks the page (SC-A12)', () => {
  it('does not throw when fetch rejects, and does not retry', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    const report = await load()
    expect(() => report({ page: 'login', source: 'window-error', message: 'boom' })).not.toThrow()
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('does not throw when fetch throws synchronously', async () => {
    fetchMock.mockImplementation(() => { throw new Error('blocked') })
    const report = await load()
    expect(() => report({ page: 'login', source: 'window-error', message: 'boom' })).not.toThrow()
  })

  it('does not throw or retry on a 500 response', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 500 }))
    const report = await load()
    report({ page: 'login', source: 'window-error', message: 'boom' })
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe('reportClientError — no page data access (SC-A15)', () => {
  it('reads no location, cookies or localStorage', () => {
    const source = readFileSync(join(process.cwd(), 'lib', 'api', 'reportClientError.ts'), 'utf8')
    expect(source).not.toMatch(/\blocation\b/)
    expect(source).not.toContain('document.cookie')
    expect(source).not.toContain('localStorage')
  })
})
