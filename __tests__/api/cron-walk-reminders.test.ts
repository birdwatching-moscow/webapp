import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const { sendWalkRemindersMock } = vi.hoisted(() => ({ sendWalkRemindersMock: vi.fn() }))

vi.mock('@/lib/reminders/sendWalkReminders', () => ({ sendWalkReminders: sendWalkRemindersMock }))
vi.mock('@/lib/appLogger', () => ({
  createAppLogger: () => ({ error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() }),
}))

import { GET, POST } from '@/app/api/cron/walk-reminders/route'

const SECRET = 'a-very-long-random-cron-secret-value'
const URL = 'http://localhost/api/cron/walk-reminders'

const req = (auth?: string, method = 'GET') =>
  new Request(URL, { method, headers: auth === undefined ? {} : { authorization: auth } })

beforeEach(() => {
  vi.clearAllMocks()
  process.env.CRON_SECRET = SECRET
  sendWalkRemindersMock.mockResolvedValue({ sent: 2, skipped: 1, failed: 0 })
})

afterEach(() => {
  delete process.env.CRON_SECRET
})

describe('cron walk-reminders — auth (SC18)', () => {
  it('401 without an Authorization header, job not run', async () => {
    const res = await GET(req())
    expect(res.status).toBe(401)
    expect(sendWalkRemindersMock).not.toHaveBeenCalled()
  })

  it.each([
    `Bearer wrong`,
    `Bearer ${SECRET}x`,
    SECRET,
    `Basic ${SECRET}`,
  ])('401 for header "%s"', async (header) => {
    const res = await GET(req(header))
    expect(res.status).toBe(401)
    expect(sendWalkRemindersMock).not.toHaveBeenCalled()
  })

  it('200 with counts for the correct bearer token (GET and POST)', async () => {
    for (const handler of [GET, POST]) {
      const res = await handler(req(`Bearer ${SECRET}`, handler === GET ? 'GET' : 'POST'))
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ sent: 2, skipped: 1, failed: 0 })
    }
    expect(sendWalkRemindersMock).toHaveBeenCalledTimes(2)
    expect(sendWalkRemindersMock.mock.calls[0][0]).toBeInstanceOf(Date)
  })
})

describe('cron walk-reminders — missing secret (SC19)', () => {
  it.each([undefined, ''])('CRON_SECRET=%j → 500 even for "Bearer "', async (value) => {
    if (value === undefined) delete process.env.CRON_SECRET
    else process.env.CRON_SECRET = value
    const res = await GET(req('Bearer '))
    expect(res.status).toBe(500)
    expect(sendWalkRemindersMock).not.toHaveBeenCalled()
  })
})

describe('cron walk-reminders — job error', () => {
  it('500 when the job throws', async () => {
    sendWalkRemindersMock.mockRejectedValue(new Error('db down'))
    const res = await GET(req(`Bearer ${SECRET}`))
    expect(res.status).toBe(500)
  })
})
