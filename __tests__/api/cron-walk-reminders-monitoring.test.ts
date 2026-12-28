import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const { sendWalkRemindersMock, log } = vi.hoisted(() => ({
  sendWalkRemindersMock: vi.fn(),
  log: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

vi.mock('@/lib/reminders/sendWalkReminders', () => ({ sendWalkReminders: sendWalkRemindersMock }))
vi.mock('@/lib/appLogger', () => ({ createAppLogger: () => log }))

import { POST } from '@/app/api/cron/walk-reminders/route'

const SECRET = 'a-very-long-random-cron-secret-value'
const URL = 'http://localhost/api/cron/walk-reminders'

const req = (auth?: string) =>
  new Request(URL, { method: 'POST', headers: auth === undefined ? {} : { authorization: auth } })

beforeEach(() => {
  vi.clearAllMocks()
  process.env.CRON_SECRET = SECRET
})

afterEach(() => {
  delete process.env.CRON_SECRET
})

describe('cron walk-reminders — unauthorized calls are logged', () => {
  it('logs a warning for a wrong secret, without the header value', async () => {
    const res = await POST(req('Bearer wrong-secret-value'))
    expect(res.status).toBe(401)
    expect(log.warn).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(log.warn.mock.calls[0])).not.toContain('wrong-secret-value')
  })

  it('logs a warning for a missing header', async () => {
    await POST(req())
    expect(log.warn).toHaveBeenCalledTimes(1)
  })

  it('does not log it as an error (no alert email for random probes)', async () => {
    await POST(req('Bearer nope'))
    expect(log.error).not.toHaveBeenCalled()
  })

  it('does not warn for a correct secret', async () => {
    sendWalkRemindersMock.mockResolvedValue({ sent: 0, skipped: 0, failed: 0 })
    await POST(req(`Bearer ${SECRET}`))
    expect(log.warn).not.toHaveBeenCalled()
  })
})

describe('cron walk-reminders — failed sends make the run fail', () => {
  it('returns 500 with the counts when any reminder failed', async () => {
    sendWalkRemindersMock.mockResolvedValue({ sent: 2, skipped: 0, failed: 1 })
    const res = await POST(req(`Bearer ${SECRET}`))
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ sent: 2, skipped: 0, failed: 1 })
  })

  it('still returns 200 when nothing failed', async () => {
    sendWalkRemindersMock.mockResolvedValue({ sent: 3, skipped: 1, failed: 0 })
    const res = await POST(req(`Bearer ${SECRET}`))
    expect(res.status).toBe(200)
  })
})
