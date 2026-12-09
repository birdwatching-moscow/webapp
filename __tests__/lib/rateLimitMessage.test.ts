import { describe, it, expect } from 'vitest'
import {
  retryAfterSeconds,
  tooManyAttemptsMessage,
  codeTooFrequentMessage,
  signInTooManyAttemptsMessage,
  signInRateLimitMessage,
} from '@/lib/auth/rateLimitMessage'
import { mapOtpVerifyError } from '@/lib/auth/mapOtpVerifyError'
import { LOGIN_CODE_RESEND_WINDOW_MS, SIGN_IN_RATE_LIMITED_ERROR, SIGN_IN_RATE_LIMIT_WINDOW_MS } from '@/lib/constants'

const MS_PER_SECOND = 1000
const DEFAULT_SECONDS = LOGIN_CODE_RESEND_WINDOW_MS / MS_PER_SECOND

const response = (headers: Record<string, string> = {}) => ({ headers: new Headers(headers) })

describe('tooManyAttemptsMessage', () => {
  it.each([
    [30, '1 минуту'],
    [60, '1 минуту'],
    [61, '2 минуты'],
    [180, '3 минуты'],
    [300, '5 минут'],
    [21 * 60, '21 минуту'],
  ])('%i seconds → "через %s"', (seconds, minutes) => {
    expect(tooManyAttemptsMessage(seconds)).toBe(
      `Слишком много попыток. Новый код можно отправить через ${minutes}.`
    )
  })

  it('never says "0 минут" for zero or negative values', () => {
    expect(tooManyAttemptsMessage(0)).toContain('через 1 минуту')
    expect(tooManyAttemptsMessage(-5)).toContain('через 1 минуту')
  })
})

describe('codeTooFrequentMessage', () => {
  it('uses the same minute rounding', () => {
    expect(codeTooFrequentMessage(150)).toBe('Код уже был отправлен. Запросить новый можно через 3 минуты.')
  })
})

describe('retryAfterSeconds', () => {
  it('reads the Retry-After header', () => {
    expect(retryAfterSeconds(response({ 'Retry-After': '120' }))).toBe(120)
  })

  it('falls back to retryAfterSeconds in the body', () => {
    expect(retryAfterSeconds(response(), { retryAfterSeconds: 45 })).toBe(45)
  })

  it('prefers the header over the body', () => {
    expect(retryAfterSeconds(response({ 'Retry-After': '90' }), { retryAfterSeconds: 10 })).toBe(90)
  })

  it('falls back to the resend window constant when neither is usable', () => {
    expect(retryAfterSeconds(response({ 'Retry-After': 'soon' }))).toBe(DEFAULT_SECONDS)
    expect(retryAfterSeconds({})).toBe(DEFAULT_SECONDS)
  })
})

describe('mapOtpVerifyError — too_many_attempts', () => {
  it('uses the resend window from code, not a hard-coded minute', () => {
    expect(mapOtpVerifyError('too_many_attempts')).toBe(tooManyAttemptsMessage(DEFAULT_SECONDS))
  })
})

describe('signInTooManyAttemptsMessage', () => {
  it.each([
    [30, '1 минуту'],
    [60, '1 минуту'],
    [150, '3 минуты'],
    [300, '5 минут'],
  ])('%i s → "через %s"', (seconds, minutes) => {
    expect(signInTooManyAttemptsMessage(seconds)).toBe(
      `Слишком много попыток входа. Попробуйте снова через ${minutes}.`
    )
  })
})

describe('signInRateLimitMessage (SC22)', () => {
  const DEFAULT_SIGN_IN_SECONDS = SIGN_IN_RATE_LIMIT_WINDOW_MS / MS_PER_SECOND

  it('is "RateLimited" — the value the server puts in the Auth.js error URL', () => {
    expect(SIGN_IN_RATE_LIMITED_ERROR).toBe('RateLimited')
  })

  it('RateLimited with a wait time in `code` → message with that wait', () => {
    expect(signInRateLimitMessage({ error: SIGN_IN_RATE_LIMITED_ERROR, code: '150' })).toBe(
      signInTooManyAttemptsMessage(150)
    )
  })

  it.each([undefined, null, '', 'abc', '0', '-5'])(
    'RateLimited with code %j → the sign-in window as the wait',
    (code) => {
      expect(signInRateLimitMessage({ error: SIGN_IN_RATE_LIMITED_ERROR, code })).toBe(
        signInTooManyAttemptsMessage(DEFAULT_SIGN_IN_SECONDS)
      )
    }
  )

  it.each(['CredentialsSignin', 'AccessDenied', null, undefined])('error %j → null', (error) => {
    expect(signInRateLimitMessage({ error, code: '150' })).toBeNull()
  })

  it('no result (signIn resolved undefined) → null', () => {
    expect(signInRateLimitMessage(undefined)).toBeNull()
  })
})
