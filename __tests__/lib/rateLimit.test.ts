import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

const { logWarnMock } = vi.hoisted(() => ({ logWarnMock: vi.fn() }))
vi.mock('@/lib/logger', () => ({
  createLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn: logWarnMock, error: vi.fn(), child: vi.fn() }),
}))

import {
  checkRateLimit,
  checkEmailCodeRateLimit,
  checkContactFormRateLimit,
  CONTACT_FORM_LIMIT,
  PRUNE_INTERVAL_MS,
  _storeSizeForTesting,
  EMAIL_CODE_LIMIT,
  RATE_LIMITS,
  _resetStoreForTesting,
  type RateLimitScope,
} from '@/lib/rateLimit'
import { LOGIN_CODE_RESEND_WINDOW_MS } from '@/lib/constants'

const IP = '1.2.3.4'
const EMAIL = 'user@test.com'
const ONE_MINUTE_MS = 60_000

beforeEach(() => {
  _resetStoreForTesting()
  logWarnMock.mockClear()
  vi.useRealTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

/** Spend the whole budget for `scope` and return the next (first blocked) result. */
function exhaust(scope: RateLimitScope, key = IP) {
  for (let i = 0; i < RATE_LIMITS[scope].maxRequests; i++) {
    expect(checkRateLimit(key, scope).allowed).toBe(true)
  }
  return checkRateLimit(key, scope)
}

describe('RATE_LIMITS — agreed per-route budgets (per minute)', () => {
  it.each([
    ['checkEmail', 10],
    ['sendCode', 5],
    ['verifyCode', 10],
    ['setInitialPassword', 5],
    ['checkout', 10],
  ] as const)('%s allows %i requests per minute', (scope, max) => {
    expect(RATE_LIMITS[scope]).toEqual({ maxRequests: max, windowMs: ONE_MINUTE_MS })
  })
})

describe('checkRateLimit — budget per scope', () => {
  it.each(Object.keys(RATE_LIMITS) as RateLimitScope[])(
    '%s: allows exactly its budget, then blocks with retryAfterSeconds',
    scope => {
      const blocked = exhaust(scope)
      expect(blocked.allowed).toBe(false)
      expect(blocked.retryAfterSeconds).toBeGreaterThan(0)
      expect(blocked.retryAfterSeconds).toBeLessThanOrEqual(RATE_LIMITS[scope].windowMs / 1000)
    }
  )
})

describe('checkRateLimit — scopes are independent (regression: shared 2/min bucket)', () => {
  it('a normal login (check email → send code → verify code) is never rate limited', () => {
    expect(checkRateLimit(IP, 'checkEmail').allowed).toBe(true)
    expect(checkRateLimit(IP, 'sendCode').allowed).toBe(true)
    expect(checkRateLimit(IP, 'verifyCode').allowed).toBe(true)
  })

  it('a few wrong codes plus a resend still fit in one minute', () => {
    checkRateLimit(IP, 'checkEmail')
    checkRateLimit(IP, 'sendCode')
    for (let i = 0; i < 3; i++) expect(checkRateLimit(IP, 'verifyCode').allowed).toBe(true)
    expect(checkRateLimit(IP, 'sendCode').allowed).toBe(true)
    expect(checkRateLimit(IP, 'verifyCode').allowed).toBe(true)
  })

  it('exhausting one scope does not affect another', () => {
    expect(exhaust('checkEmail').allowed).toBe(false)
    expect(checkRateLimit(IP, 'verifyCode').allowed).toBe(true)
    expect(checkRateLimit(IP, 'sendCode').allowed).toBe(true)
  })

  it('different keys have independent counters within a scope', () => {
    expect(exhaust('sendCode', 'a').allowed).toBe(false)
    expect(checkRateLimit('b', 'sendCode').allowed).toBe(true)
  })
})

describe('checkRateLimit — fixed window', () => {
  it('retryAfterSeconds decreases as time passes within the window', () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    exhaust('sendCode')

    vi.setSystemTime(10_000)
    const result = checkRateLimit(IP, 'sendCode')
    expect(result.allowed).toBe(false)
    expect(result.retryAfterSeconds).toBeLessThanOrEqual(50)
  })

  it('a blocked client retrying repeatedly does not extend the window', () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    exhaust('sendCode')
    for (let i = 0; i < 10; i++) checkRateLimit(IP, 'sendCode')

    vi.setSystemTime(ONE_MINUTE_MS + 1)
    expect(checkRateLimit(IP, 'sendCode')).toEqual({ allowed: true, retryAfterSeconds: 0 })
  })

  it('the full budget is available again after the window expires', () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    expect(exhaust('verifyCode').allowed).toBe(false)

    vi.setSystemTime(ONE_MINUTE_MS + 1)
    expect(exhaust('verifyCode').allowed).toBe(false)
  })
})

describe('checkEmailCodeRateLimit — codes sent to one email', () => {
  it('allows 3 codes per resend window (was 1, which blocked "back → send again")', () => {
    expect(EMAIL_CODE_LIMIT).toEqual({ maxRequests: 3, windowMs: LOGIN_CODE_RESEND_WINDOW_MS })
  })

  it('going back and requesting the code again within a minute is allowed', () => {
    expect(checkEmailCodeRateLimit(EMAIL).allowed).toBe(true)
    expect(checkEmailCodeRateLimit(EMAIL).allowed).toBe(true)
  })

  it('blocks the 4th code within the window with a retry time', () => {
    for (let i = 0; i < EMAIL_CODE_LIMIT.maxRequests; i++) {
      expect(checkEmailCodeRateLimit(EMAIL).allowed).toBe(true)
    }
    const blocked = checkEmailCodeRateLimit(EMAIL)
    expect(blocked.allowed).toBe(false)
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0)
  })

  it('different emails have independent budgets', () => {
    for (let i = 0; i <= EMAIL_CODE_LIMIT.maxRequests; i++) checkEmailCodeRateLimit(EMAIL)
    expect(checkEmailCodeRateLimit('other@test.com').allowed).toBe(true)
  })
})

describe('rate limit rejections are logged (to see which limit fired)', () => {
  it('logs the scope when a route limit blocks', () => {
    exhaust('sendCode')
    expect(logWarnMock).toHaveBeenCalledWith(
      'rate limited',
      expect.objectContaining({ scope: 'sendCode', retryAfterSeconds: expect.any(Number) })
    )
  })

  it('logs the email-code scope when the per-email limit blocks', () => {
    for (let i = 0; i <= EMAIL_CODE_LIMIT.maxRequests; i++) checkEmailCodeRateLimit(EMAIL)
    expect(logWarnMock).toHaveBeenCalledWith('rate limited', expect.objectContaining({ scope: 'emailCode' }))
  })

  it('never writes the IP or email into the log', () => {
    exhaust('sendCode')
    for (let i = 0; i <= EMAIL_CODE_LIMIT.maxRequests; i++) checkEmailCodeRateLimit(EMAIL)
    const logged = JSON.stringify(logWarnMock.mock.calls)
    expect(logged).not.toContain(IP)
    expect(logged).not.toContain(EMAIL)
  })

  it('does not log allowed requests', () => {
    checkRateLimit(IP, 'checkEmail')
    checkEmailCodeRateLimit(EMAIL)
    expect(logWarnMock).not.toHaveBeenCalled()
  })
})

// ---------------------------------------------------------------------------
// add-rate-limiting spec (dev/specs/add-rate-limiting/spec.md)
// ---------------------------------------------------------------------------

describe('RATE_LIMITS — new scopes (SC8)', () => {
  it.each([
    ['signIn', 10],
    ['requestPasswordReset', 5],
    ['resetPassword', 5],
  ])('%s allows %i requests per minute', (scope, max) => {
    expect((RATE_LIMITS as Record<string, unknown>)[scope]).toEqual({
      maxRequests: max,
      windowMs: ONE_MINUTE_MS,
    })
  })
})

describe('checkRateLimit — sliding window (SC2–SC5)', () => {
  const SCOPE: RateLimitScope = 'sendCode'
  const MAX = RATE_LIMITS[SCOPE].maxRequests
  const WINDOW = RATE_LIMITS[SCOPE].windowMs
  const LATE_IN_WINDOW_MS = WINDOW - 1000

  /** One request at t=0, the rest of the budget late in the window. */
  function fillAcrossWindow() {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    expect(checkRateLimit(IP, SCOPE).allowed).toBe(true)
    vi.setSystemTime(LATE_IN_WINDOW_MS)
    for (let i = 1; i < MAX; i++) expect(checkRateLimit(IP, SCOPE).allowed).toBe(true)
  }

  it('SC2: no burst at the window boundary — only the expired request frees a slot', () => {
    fillAcrossWindow()

    vi.setSystemTime(WINDOW + 1)
    // Only the t=0 request has left the window; the late ones still count.
    expect(checkRateLimit(IP, SCOPE).allowed).toBe(true)
    expect(checkRateLimit(IP, SCOPE).allowed).toBe(false)
  })

  it('SC3: the slots come back one by one as old requests leave the window', () => {
    fillAcrossWindow()

    vi.setSystemTime(WINDOW + 1)
    expect(checkRateLimit(IP, SCOPE).allowed).toBe(true)

    vi.setSystemTime(LATE_IN_WINDOW_MS + WINDOW + 1)
    // All late requests have expired now — the full budget minus the one at WINDOW+1.
    for (let i = 1; i < MAX; i++) expect(checkRateLimit(IP, SCOPE).allowed).toBe(true)
    expect(checkRateLimit(IP, SCOPE).allowed).toBe(false)
  })

  it('SC4: blocked requests are not recorded', () => {
    fillAcrossWindow()
    for (let i = 0; i < 100; i++) expect(checkRateLimit(IP, SCOPE).allowed).toBe(false)

    vi.setSystemTime(WINDOW + 1)
    expect(checkRateLimit(IP, SCOPE).allowed).toBe(true)
    expect(checkRateLimit(IP, SCOPE).allowed).toBe(false)
  })

  it('SC5: retryAfterSeconds is the time until the oldest request leaves the window', () => {
    fillAcrossWindow()

    vi.setSystemTime(WINDOW - 30_000)
    // Oldest request at t=0 → frees at t=WINDOW → 30 s away.
    expect(checkRateLimit(IP, SCOPE)).toEqual({ allowed: false, retryAfterSeconds: 30 })
  })

  it('SC5: retryAfterSeconds is at least 1 when a slot frees within the next second', () => {
    fillAcrossWindow()

    vi.setSystemTime(WINDOW - 1)
    expect(checkRateLimit(IP, SCOPE)).toEqual({ allowed: false, retryAfterSeconds: 1 })
  })

  it('SC5: retryAfterSeconds is an integer', () => {
    fillAcrossWindow()

    vi.setSystemTime(WINDOW - 12_345)
    const { retryAfterSeconds } = checkRateLimit(IP, SCOPE)
    expect(Number.isInteger(retryAfterSeconds)).toBe(true)
    expect(retryAfterSeconds).toBe(13)
  })
})

describe('per-email and contact-form limiters use the sliding window (SC7)', () => {
  it('checkEmailCodeRateLimit: no burst at the window boundary', () => {
    const { maxRequests, windowMs } = EMAIL_CODE_LIMIT
    vi.useFakeTimers()
    vi.setSystemTime(0)
    expect(checkEmailCodeRateLimit(EMAIL).allowed).toBe(true)
    vi.setSystemTime(windowMs - 1000)
    for (let i = 1; i < maxRequests; i++) expect(checkEmailCodeRateLimit(EMAIL).allowed).toBe(true)

    vi.setSystemTime(windowMs + 1)
    expect(checkEmailCodeRateLimit(EMAIL).allowed).toBe(true)
    expect(checkEmailCodeRateLimit(EMAIL).allowed).toBe(false)
  })

  it('checkContactFormRateLimit: no burst at the window boundary', () => {
    expect(CONTACT_FORM_LIMIT).toBeDefined()
    const { maxRequests, windowMs } = CONTACT_FORM_LIMIT
    vi.useFakeTimers()
    vi.setSystemTime(0)
    expect(checkContactFormRateLimit(IP).allowed).toBe(true)
    vi.setSystemTime(windowMs - 1000)
    for (let i = 1; i < maxRequests; i++) expect(checkContactFormRateLimit(IP).allowed).toBe(true)

    vi.setSystemTime(windowMs + 1)
    expect(checkContactFormRateLimit(IP).allowed).toBe(true)
    expect(checkContactFormRateLimit(IP).allowed).toBe(false)
  })
})

describe('stale keys are pruned (SC9)', () => {
  const STALE_KEYS = 50
  const WINDOW = RATE_LIMITS.checkEmail.windowMs

  it('removes keys whose requests have all left the window, keeps live ones', () => {
    expect(typeof PRUNE_INTERVAL_MS).toBe('number')
    expect(typeof _storeSizeForTesting).toBe('function')

    vi.useFakeTimers()
    vi.setSystemTime(0)
    for (let i = 0; i < STALE_KEYS; i++) checkRateLimit(`10.0.0.${i}`, 'checkEmail')
    expect(_storeSizeForTesting()).toBe(STALE_KEYS)

    const later = WINDOW + PRUNE_INTERVAL_MS + 1
    vi.setSystemTime(later - 1000)
    checkRateLimit('live', 'checkEmail')

    vi.setSystemTime(later)
    checkRateLimit('trigger', 'checkEmail')
    expect(_storeSizeForTesting()).toBe(2)
  })
})
