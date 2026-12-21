import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const { executeRawMock, logMock } = vi.hoisted(() => ({
  executeRawMock: vi.fn(),
  logMock: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

// Only $executeRaw exists: any read-then-write (findUnique/update/upsert) would throw and be logged
vi.mock('@/lib/prisma', () => ({ prisma: { $executeRaw: executeRawMock } }))
vi.mock('@/lib/appLogger', () => ({ createAppLogger: () => logMock }))

import { recordVisit, _resetVisitLimitsForTesting } from '@/lib/attribution/visits'

const IP = '198.51.100.7'
const TG = { source: 'telegram', medium: null, campaign: 'spring', referrerHost: 't.me' }

const call = (i = 0) => {
  const [strings, ...values] = executeRawMock.mock.calls[i] as [TemplateStringsArray, ...unknown[]]
  return { sql: strings.join('?'), values }
}

beforeEach(() => {
  vi.clearAllMocks()
  _resetVisitLimitsForTesting()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-20T23:30:00Z'))
  executeRawMock.mockResolvedValue(1)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('recordVisit — one atomic, parameterised statement (SC-2, SC-3)', () => {
  it('one INSERT … ON CONFLICT … count + 1 with values as parameters', async () => {
    await recordVisit(TG, IP)
    expect(executeRawMock).toHaveBeenCalledTimes(1)
    const { sql, values } = call()
    expect(sql).toMatch(/INSERT INTO "SourceVisit"/)
    expect(sql).toMatch(/ON CONFLICT\s*\(\s*"day",\s*"source",\s*"medium",\s*"campaign",\s*"referrerHost"\s*\)\s*DO UPDATE/)
    expect(sql).toMatch(/"count"\s*=\s*"SourceVisit"\."count"\s*\+\s*1/)
    for (const v of ['telegram', 'spring', 't.me']) {
      expect(values).toContain(v)
      expect(sql).not.toContain(v)
    }
    expect(logMock.error).not.toHaveBeenCalled()
  })

  it('absent fields are written as "", never null', async () => {
    await recordVisit(TG, IP)
    const { values } = call()
    expect(values).toContain('')
    expect(values).not.toContain(null)
    expect(values).not.toContain(undefined)
  })

  it('day is the Moscow date: 23:30 UTC on 20 Dec is 21 Dec', async () => {
    await recordVisit(TG, IP)
    expect(call().values).toContain('2026-12-21')
  })

  it('the client IP is never written', async () => {
    await recordVisit(TG, IP)
    expect(call().values).not.toContain(IP)
  })
})

describe('recordVisit never throws (SC-4)', () => {
  it.each([
    ['rejects', () => executeRawMock.mockRejectedValue(new Error('relation "SourceVisit" does not exist'))],
    ['throws synchronously', () => executeRawMock.mockImplementation(() => { throw new Error('boom') })],
  ])('the write %s → resolves, logs once without a message key or request values', async (_label, arrange) => {
    arrange()
    await expect(recordVisit(TG, IP)).resolves.toBeUndefined()
    expect(logMock.error).toHaveBeenCalledTimes(1)
    const context = (logMock.error.mock.calls[0][1] ?? {}) as Record<string, unknown>
    expect(context).not.toHaveProperty('message')
    const logged = JSON.stringify(logMock.error.mock.calls[0])
    for (const v of ['telegram', 'spring', IP]) expect(logged).not.toContain(v)
  })
})

describe('no server-side dedupe of cookie-less visitors (SC-17)', () => {
  it('the same visitor without a cookie is counted every time', async () => {
    for (let i = 0; i < 3; i++) await recordVisit(TG, IP)
    expect(executeRawMock).toHaveBeenCalledTimes(3)
  })
})
