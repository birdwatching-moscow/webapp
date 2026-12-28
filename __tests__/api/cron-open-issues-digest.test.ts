import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const { digestMock, log } = vi.hoisted(() => ({
  digestMock: vi.fn(),
  log: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

vi.mock('@/lib/jobs/sendOpenIssuesDigest', () => ({ sendOpenIssuesDigest: digestMock }))
vi.mock('@/lib/appLogger', () => ({ createAppLogger: () => log }))
vi.mock('@/lib/prisma', () => ({ prisma: { order: { findMany: vi.fn() } } }))

import { GET, POST } from '@/app/api/cron/open-issues-digest/route'

const SECRET = 'a-very-long-random-cron-secret-value'
const URL = 'http://localhost/api/cron/open-issues-digest'

const req = (auth?: string, method = 'POST') =>
  new Request(URL, { method, headers: auth === undefined ? {} : { authorization: auth } })

beforeEach(() => {
  vi.clearAllMocks()
  process.env.CRON_SECRET = SECRET
  digestMock.mockResolvedValue({ open: 2, listed: 2, sent: true })
})

afterEach(() => {
  delete process.env.CRON_SECRET
})

describe('cron open-issues-digest — auth (SC-11)', () => {
  it('500 «Not configured» and one error log without CRON_SECRET; job not run', async () => {
    delete process.env.CRON_SECRET
    const res = await POST(req(`Bearer ${SECRET}`))
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'Not configured' })
    expect(log.error).toHaveBeenCalledTimes(1)
    expect(digestMock).not.toHaveBeenCalled()
  })

  it.each([[undefined], ['Bearer wrong']])('401 and a warn for header %s; job not run', async (header) => {
    const res = await POST(req(header))
    expect(res.status).toBe(401)
    expect(log.warn).toHaveBeenCalledTimes(1)
    expect(log.error).not.toHaveBeenCalled()
    expect(digestMock).not.toHaveBeenCalled()
  })

  it('500 «Internal error» and an error log when the job throws', async () => {
    digestMock.mockRejectedValue(new Error('db down'))
    const res = await POST(req(`Bearer ${SECRET}`))
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'Internal error' })
    expect(log.error).toHaveBeenCalledTimes(1)
  })
})

describe('cron open-issues-digest — results (SC-9, SC-10)', () => {
  it('200 with the counts and an info log with ids only after a send (GET and POST)', async () => {
    digestMock.mockResolvedValue({ open: 2, listed: 2, sent: true, orderIds: ['o-1', 'o-2'] })
    for (const handler of [GET, POST]) {
      const res = await handler(req(`Bearer ${SECRET}`, handler === GET ? 'GET' : 'POST'))
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ open: 2, listed: 2, sent: true })
    }
    expect(log.info).toHaveBeenCalledWith('open payment issues digest sent', expect.objectContaining({ open: 2, listed: 2, orderIds: ['o-1', 'o-2'] }))
  })

  it('200 and no info log when there is nothing to report', async () => {
    digestMock.mockResolvedValue({ open: 0, listed: 0, sent: false })
    const res = await POST(req(`Bearer ${SECRET}`))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ open: 0, listed: 0, sent: false })
    expect(log.info).not.toHaveBeenCalled()
  })

  it('500 «Send failed» and a warn (not an error) when the email was not sent', async () => {
    digestMock.mockResolvedValue({ open: 3, listed: 3, sent: false })
    const res = await POST(req(`Bearer ${SECRET}`))
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'Send failed', open: 3, listed: 3 })
    expect(log.warn).toHaveBeenCalledWith('open payment issues digest not sent', expect.objectContaining({ open: 3 }))
    expect(log.error).not.toHaveBeenCalled()
  })
})
