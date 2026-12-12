import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const { cleanupMock, log } = vi.hoisted(() => ({
  cleanupMock: vi.fn(),
  log: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

vi.mock('@/lib/jobs/cleanupExpiredTokens', () => ({ cleanupExpiredTokens: cleanupMock }))
vi.mock('@/lib/appLogger', () => ({ createAppLogger: () => log }))

import { GET, POST } from '@/app/api/cron/cleanup-expired-tokens/route'

const SECRET = 'a-very-long-random-cron-secret-value'
const URL = 'http://localhost/api/cron/cleanup-expired-tokens'
const RESULT = { loginCodes: 4, passwordResetTokens: 1, adminLoginChallenges: 0 }
const EMPTY = { loginCodes: 0, passwordResetTokens: 0, adminLoginChallenges: 0 }

const req = (auth?: string, method = 'POST') =>
  new Request(URL, { method, headers: auth === undefined ? {} : { authorization: auth } })

beforeEach(() => {
  vi.clearAllMocks()
  process.env.CRON_SECRET = SECRET
  cleanupMock.mockResolvedValue(RESULT)
})

afterEach(() => {
  delete process.env.CRON_SECRET
})

describe('cron cleanup-expired-tokens — auth', () => {
  it('500 and an error log when CRON_SECRET is not set', async () => {
    delete process.env.CRON_SECRET
    const res = await POST(req(`Bearer ${SECRET}`))
    expect(res.status).toBe(500)
    expect(log.error).toHaveBeenCalledTimes(1)
    expect(cleanupMock).not.toHaveBeenCalled()
  })

  it.each([[undefined], ['Bearer wrong'], [`Bearer ${SECRET}x`], [SECRET]])('401 and a warn for header %s', async (header) => {
    const res = await POST(req(header))
    expect(res.status).toBe(401)
    expect(log.warn).toHaveBeenCalledTimes(1)
    expect(log.error).not.toHaveBeenCalled()
    expect(JSON.stringify(log.warn.mock.calls)).not.toContain('wrong')
    expect(cleanupMock).not.toHaveBeenCalled()
  })

  it('uses the shared lib/api/cronAuth check', () => {
    const source = readFileSync(join(process.cwd(), 'app', 'api', 'cron', 'cleanup-expired-tokens', 'route.ts'), 'utf8')
    expect(source).toContain("from '@/lib/api/cronAuth'")
    expect(source).not.toContain('timingSafeEqual')
  })
})

describe('cron cleanup-expired-tokens — run result', () => {
  it('runs the job and returns 200 with the deleted counts (GET and POST)', async () => {
    for (const handler of [GET, POST]) {
      const res = await handler(req(`Bearer ${SECRET}`, handler === GET ? 'GET' : 'POST'))
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual(RESULT)
    }
    expect(cleanupMock).toHaveBeenCalledTimes(2)
    expect(cleanupMock.mock.calls[0][0]).toBeInstanceOf(Date)
  })

  it('writes an info summary when rows were deleted', async () => {
    await POST(req(`Bearer ${SECRET}`))
    expect(log.info).toHaveBeenCalledWith('expired tokens cleaned up', RESULT)
  })

  it('200 and no summary log when nothing was deleted', async () => {
    cleanupMock.mockResolvedValue(EMPTY)
    const res = await POST(req(`Bearer ${SECRET}`))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual(EMPTY)
    expect(log.info).not.toHaveBeenCalled()
  })

  it('500 and an error log when the job throws, so the heartbeat ping is skipped', async () => {
    cleanupMock.mockRejectedValue(new Error('db down'))
    const res = await POST(req(`Bearer ${SECRET}`))
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'Internal error' })
    expect(log.error).toHaveBeenCalledWith('expired token cleanup failed', expect.anything())
  })
})
