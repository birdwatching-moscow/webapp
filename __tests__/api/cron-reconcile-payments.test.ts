import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const { reconcileMock, log } = vi.hoisted(() => ({
  reconcileMock: vi.fn(),
  log: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

vi.mock('@/lib/jobs/reconcilePayments', () => ({ reconcilePayments: reconcileMock }))
vi.mock('@/lib/appLogger', () => ({ createAppLogger: () => log }))

import { GET, POST } from '@/app/api/cron/reconcile-payments/route'
import { isAuthorizedCronRequest } from '@/lib/api/cronAuth'

const SECRET = 'a-very-long-random-cron-secret-value'
const URL = 'http://localhost/api/cron/reconcile-payments'
const EMPTY = { checked: 0, paid: 0, canceled: 0, pending: 0, failed: 0 }

const req = (auth?: string, method = 'POST') =>
  new Request(URL, { method, headers: auth === undefined ? {} : { authorization: auth } })

beforeEach(() => {
  vi.clearAllMocks()
  process.env.CRON_SECRET = SECRET
  reconcileMock.mockResolvedValue({ checked: 2, paid: 1, canceled: 0, pending: 1, failed: 0 })
})

afterEach(() => {
  delete process.env.CRON_SECRET
})

describe('cron reconcile-payments — auth (SC-B13)', () => {
  it('500 and an error log when CRON_SECRET is not set', async () => {
    delete process.env.CRON_SECRET
    const res = await POST(req(`Bearer ${SECRET}`))
    expect(res.status).toBe(500)
    expect(log.error).toHaveBeenCalledTimes(1)
    expect(reconcileMock).not.toHaveBeenCalled()
  })

  it.each([[undefined], ['Bearer wrong'], [`Bearer ${SECRET}x`], [SECRET]])('401 and a warn for header %s', async (header) => {
    const res = await POST(req(header))
    expect(res.status).toBe(401)
    expect(log.warn).toHaveBeenCalledTimes(1)
    expect(log.error).not.toHaveBeenCalled()
    expect(JSON.stringify(log.warn.mock.calls)).not.toContain('wrong')
    expect(reconcileMock).not.toHaveBeenCalled()
  })

  it('runs the job and returns 200 with counts for the correct bearer (GET and POST)', async () => {
    for (const handler of [GET, POST]) {
      const res = await handler(req(`Bearer ${SECRET}`, handler === GET ? 'GET' : 'POST'))
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ checked: 2, paid: 1, canceled: 0, pending: 1, failed: 0 })
    }
    expect(reconcileMock).toHaveBeenCalledTimes(2)
  })
})

describe('cron reconcile-payments — run result (SC-B14)', () => {
  it('500 when any order failed, so the heartbeat ping is skipped', async () => {
    reconcileMock.mockResolvedValue({ ...EMPTY, checked: 3, failed: 1 })
    const res = await POST(req(`Bearer ${SECRET}`))
    expect(res.status).toBe(500)
  })

  it('500 and an error log when the job throws', async () => {
    reconcileMock.mockRejectedValue(new Error('db down'))
    const res = await POST(req(`Bearer ${SECRET}`))
    expect(res.status).toBe(500)
    expect(log.error).toHaveBeenCalledWith('payment reconciliation run failed', expect.anything())
  })

  it('200 and no summary log when nothing was checked', async () => {
    reconcileMock.mockResolvedValue(EMPTY)
    const res = await POST(req(`Bearer ${SECRET}`))
    expect(res.status).toBe(200)
    expect(log.info).not.toHaveBeenCalled()
  })

  it('200 when the run was skipped by the overlap guard', async () => {
    reconcileMock.mockResolvedValue({ skipped: true })
    const res = await POST(req(`Bearer ${SECRET}`))
    expect(res.status).toBe(200)
  })

  it('writes an info summary when orders were checked', async () => {
    await POST(req(`Bearer ${SECRET}`))
    expect(log.info).toHaveBeenCalledWith('payment reconciliation run', expect.objectContaining({ checked: 2, paid: 1 }))
  })
})

describe('shared cron auth (SC-B15)', () => {
  it.each([
    [null, false],
    ['Bearer wrong', false],
    [`Bearer ${SECRET}x`, false],
    [SECRET, false],
    [`Basic ${SECRET}`, false],
    [`Bearer ${SECRET}`, true],
  ])('isAuthorizedCronRequest(%s) is %s', (header, expected) => {
    expect(isAuthorizedCronRequest(header, SECRET)).toBe(expected)
  })

  it.each([['walk-reminders'], ['reconcile-payments']])('the %s route uses lib/api/cronAuth', (route) => {
    const source = readFileSync(join(process.cwd(), 'app', 'api', 'cron', route, 'route.ts'), 'utf8')
    expect(source).toContain("from '@/lib/api/cronAuth'")
    expect(source).not.toContain('timingSafeEqual')
  })
})
