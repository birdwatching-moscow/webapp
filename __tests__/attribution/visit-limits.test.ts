import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const { executeRawMock, logMock } = vi.hoisted(() => ({
  executeRawMock: vi.fn(),
  logMock: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

vi.mock('@/lib/prisma', () => ({ prisma: { $executeRaw: executeRawMock } }))
vi.mock('@/lib/appLogger', () => ({ createAppLogger: () => logMock }))

import { recordVisit, _resetVisitLimitsForTesting } from '@/lib/attribution/visits'
import {
  MAX_VISIT_ROWS_PER_DAY,
  OVERFLOW_CHANNEL_LABEL,
  OVERFLOW_SOURCE,
  VISIT_RATE_LIMIT,
} from '@/lib/attribution/constants'
import { sanitizeSource } from '@/lib/attribution/sanitize'
import { resolveChannel } from '@/lib/attribution/channels'

const HOUR_MS = 60 * 60 * 1000
const visit = (campaign = 'spring') => ({ source: 'telegram', medium: null, campaign, referrerHost: null })
const valuesOf = (i: number) => (executeRawMock.mock.calls[i] as unknown[]).slice(1)
const lastValues = () => valuesOf(executeRawMock.mock.calls.length - 1)

beforeEach(() => {
  vi.clearAllMocks()
  _resetVisitLimitsForTesting()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-21T09:00:00Z'))
  executeRawMock.mockResolvedValue(1)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('per-IP rate limit (SC-6)', () => {
  it('30 counted visits per hour per IP', () => {
    expect(VISIT_RATE_LIMIT).toEqual({ maxRequests: 30, windowMs: HOUR_MS })
  })

  it('the 30th visit is written, the 31st is not; another IP still counts', async () => {
    for (let i = 0; i < 30; i++) await recordVisit(visit(), '10.0.0.1')
    expect(executeRawMock).toHaveBeenCalledTimes(30)
    await recordVisit(visit(), '10.0.0.1')
    expect(executeRawMock).toHaveBeenCalledTimes(30)
    await recordVisit(visit(), '10.0.0.2')
    expect(executeRawMock).toHaveBeenCalledTimes(31)
  })

  it('after the window the IP is counted again', async () => {
    for (let i = 0; i < 31; i++) await recordVisit(visit(), '10.0.0.1')
    vi.setSystemTime(new Date(Date.now() + HOUR_MS + 1))
    await recordVisit(visit(), '10.0.0.1')
    expect(executeRawMock).toHaveBeenCalledTimes(31)
  })

  it('a blocked visit is silent: no warning per visit', async () => {
    for (let i = 0; i < 40; i++) await recordVisit(visit(), '10.0.0.1')
    expect(logMock.warn).not.toHaveBeenCalled()
    expect(logMock.error).not.toHaveBeenCalled()
  })

  it('the fallback key "unknown" works without throwing', async () => {
    await expect(recordVisit(visit(), 'unknown')).resolves.toBeUndefined()
    expect(executeRawMock).toHaveBeenCalledTimes(1)
  })
})

describe('distinct-row cap per Moscow day (SC-7)', () => {
  const fillCap = async () => {
    for (let i = 0; i < MAX_VISIT_ROWS_PER_DAY; i++) await recordVisit(visit(`c${i}`), `10.1.${Math.floor(i / 250)}.${i % 250}`)
  }

  it('500 distinct keys a day; the 501st new key goes to the overflow bucket', async () => {
    expect(MAX_VISIT_ROWS_PER_DAY).toBe(500)
    await fillCap()
    expect(lastValues()).toContain('c499')
    await recordVisit(visit('c-new'), '10.9.9.9')
    const values = lastValues()
    expect(values).toContain(OVERFLOW_SOURCE)
    expect(values).not.toContain('c-new')
    expect(values).not.toContain('telegram')
  })

  it('a key already seen today keeps its own row', async () => {
    await fillCap()
    await recordVisit(visit('c5'), '10.9.9.8')
    expect(lastValues()).toContain('c5')
    expect(lastValues()).not.toContain(OVERFLOW_SOURCE)
  })

  it('the cap resets when the Moscow day changes', async () => {
    await fillCap()
    vi.setSystemTime(new Date('2026-12-21T21:00:00Z')) // 00:00 on 22 Dec in Moscow
    await recordVisit(visit('c-new'), '10.9.9.7')
    expect(lastValues()).toContain('c-new')
    expect(lastValues()).toContain('2026-12-22')
  })
})

describe('overflow bucket (SC-8)', () => {
  it('"(other)" can never come from a real mark and is shown as «Прочие метки»', () => {
    expect(OVERFLOW_SOURCE).toBe('(other)')
    expect(OVERFLOW_CHANNEL_LABEL).toBe('Прочие метки')
    expect(sanitizeSource(OVERFLOW_SOURCE)).toBeNull()
    expect(resolveChannel({ source: OVERFLOW_SOURCE, referrerHost: null })).toBe('Прочие метки')
  })
})
