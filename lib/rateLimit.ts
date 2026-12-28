import { LOGIN_CODE_RESEND_WINDOW_MS, SIGN_IN_RATE_LIMIT_WINDOW_MS } from '@/lib/constants'
import { createLogger } from '@/lib/logger'
import { VISIT_RATE_LIMIT } from '@/lib/attribution/constants'

const ONE_MINUTE_MS = 60_000
const MS_PER_SECOND = 1000
const MIN_RETRY_AFTER_SECONDS = 1

const log = createLogger('rate-limit')

/**
 * Per-route budgets. Each scope has its own counter, so the steps of one flow
 * (check email → send code → verify code → sign in) never eat each other's budget.
 * Brute force on codes is additionally capped per code by LOGIN_CODE_MAX_ATTEMPTS,
 * and sending codes per email by checkEmailCodeRateLimit.
 */
export const RATE_LIMITS = {
  /** POST /api/auth/check-email */
  checkEmail:           { maxRequests: 10, windowMs: ONE_MINUTE_MS },
  /** POST /api/auth/request-login-code, /api/auth/register — both send an email */
  sendCode:             { maxRequests: 5,  windowMs: ONE_MINUTE_MS },
  /** POST /api/auth/verify-login-code, /api/auth/verify-registration-code */
  verifyCode:           { maxRequests: 10, windowMs: ONE_MINUTE_MS },
  /** POST /api/auth/set-initial-password */
  setInitialPassword:   { maxRequests: 5,  windowMs: ONE_MINUTE_MS },
  /** POST /api/auth/callback/* — Auth.js credential sign-in (password, code, 2FA) */
  signIn:               { maxRequests: 10, windowMs: SIGN_IN_RATE_LIMIT_WINDOW_MS },
  /** POST /api/auth/<admin path>/request-password-reset — sends an email */
  requestPasswordReset: { maxRequests: 5,  windowMs: ONE_MINUTE_MS },
  /** POST /api/auth/<admin path>/reset-password */
  resetPassword:        { maxRequests: 5,  windowMs: ONE_MINUTE_MS },
  /** POST /api/checkout — keyed by user id */
  checkout:             { maxRequests: 10, windowMs: ONE_MINUTE_MS },
  /** POST /api/client-errors — public browser error reports */
  clientError:          { maxRequests: 5,  windowMs: ONE_MINUTE_MS },
  /** «Отправить тестовое письмо» on /admin/alerts — keyed by admin id */
  alertTest:            { maxRequests: 1,  windowMs: ONE_MINUTE_MS },
} as const

export type RateLimitScope = keyof typeof RATE_LIMITS

type Limit = { maxRequests: number; windowMs: number }

/**
 * Codes emailed to one address. 3 per window lets people go back and request
 * again or resend once or twice, while still stopping mail-bombing an inbox.
 */
export const EMAIL_CODE_LIMIT = { maxRequests: 3, windowMs: LOGIN_CODE_RESEND_WINDOW_MS } as const

export const CONTACT_FORM_LIMIT = { maxRequests: 3, windowMs: 10 * ONE_MINUTE_MS } as const

/** How often a store is swept for keys with no requests left inside their window. */
export const PRUNE_INTERVAL_MS = ONE_MINUTE_MS

export type RateLimitResult = { allowed: boolean; retryAfterSeconds: number }

/** Timestamps of allowed requests, oldest first. */
type Entry = { timestamps: number[]; windowMs: number }
type Store = { entries: Map<string, Entry>; lastPrunedAt: number | null }

const createStore = (): Store => ({ entries: new Map(), lastPrunedAt: null })

const scopedStore = createStore()
const emailStore = createStore()
const contactFormStore = createStore()
const visitStore = createStore()
const ALL_STORES = [scopedStore, emailStore, contactFormStore, visitStore]

export function _resetStoreForTesting(): void {
  for (const store of ALL_STORES) {
    store.entries.clear()
    store.lastPrunedAt = null
  }
}

/** Number of tracked keys across the route-scoped limiter (tests only). */
export function _storeSizeForTesting(): number {
  return scopedStore.entries.size
}

/** Lazy sweep on access — no timers, so nothing holds the process open. */
function pruneIfDue(store: Store, now: number): void {
  if (store.lastPrunedAt === null) {
    store.lastPrunedAt = now
    return
  }
  if (now - store.lastPrunedAt < PRUNE_INTERVAL_MS) return

  store.lastPrunedAt = now
  for (const [key, entry] of store.entries) {
    const newest = entry.timestamps.at(-1)
    if (newest === undefined || newest <= now - entry.windowMs) store.entries.delete(key)
  }
}

/**
 * Sliding-window log. Only allowed requests are recorded, so a blocked client
 * that keeps retrying is not locked out for longer than the window.
 * `scope` is only a label for the log — the key (IP, email, user id) is never logged.
 */
function check(
  store: Store,
  scope: string,
  key: string,
  { maxRequests, windowMs }: Limit,
  { quiet = false }: { quiet?: boolean } = {},
): RateLimitResult {
  const now = Date.now()
  pruneIfDue(store, now)

  const windowStart = now - windowMs
  const entry = store.entries.get(key) ?? { timestamps: [], windowMs }
  entry.timestamps = entry.timestamps.filter((t) => t > windowStart)

  if (entry.timestamps.length >= maxRequests) {
    store.entries.set(key, entry)
    const freesAt = entry.timestamps[0] + windowMs
    const retryAfterSeconds = Math.max(MIN_RETRY_AFTER_SECONDS, Math.ceil((freesAt - now) / MS_PER_SECOND))
    if (!quiet) log.warn('rate limited', { scope, retryAfterSeconds })
    return { allowed: false, retryAfterSeconds }
  }

  entry.timestamps.push(now)
  store.entries.set(key, entry)
  return { allowed: true, retryAfterSeconds: 0 }
}

/** `key` is the client IP (or user id for checkout); `scope` picks the route's budget. */
export function checkRateLimit(key: string, scope: RateLimitScope): RateLimitResult {
  return check(scopedStore, scope, `${scope}:${key}`, RATE_LIMITS[scope])
}

export function checkEmailCodeRateLimit(email: string): RateLimitResult {
  return check(emailStore, 'emailCode', email, EMAIL_CODE_LIMIT)
}

export function checkContactFormRateLimit(ip: string): RateLimitResult {
  return check(contactFormStore, 'contactForm', ip, CONTACT_FORM_LIMIT)
}

/**
 * Counted first visits per client IP (visitor-conversion). Quiet: a flood of cookie-less visits
 * must not flood the logs too — a blocked visit is simply not counted.
 */
export function checkVisitRateLimit(ip: string): RateLimitResult {
  return check(visitStore, 'sourceVisit', ip, VISIT_RATE_LIMIT, { quiet: true })
}
