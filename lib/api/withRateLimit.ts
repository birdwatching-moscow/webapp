import { NextResponse } from 'next/server'
import { checkRateLimit, type RateLimitScope } from '@/lib/rateLimit'
import { getClientIp } from '@/lib/clientIp'
import { HTTP_STATUS_TOO_MANY_REQUESTS, SIGN_IN_RATE_LIMITED_ERROR } from '@/lib/constants'

const TOO_MANY_REQUESTS_BODY = { error: 'Too many requests' }

/** Auth.js error page; signIn() reads `error` and `code` from its query string. */
const AUTH_ERROR_PATH = '/api/auth/error'

const tooManyRequests = (retryAfterSeconds: number, body: unknown = TOO_MANY_REQUESTS_BODY) =>
  NextResponse.json(body, {
    status: HTTP_STATUS_TOO_MANY_REQUESTS,
    headers: { 'Retry-After': String(retryAfterSeconds) },
  })

/** Returns the 429 response when `key` is over budget for `scope`, otherwise null. */
export const enforceRateLimit = async (key: string, scope: RateLimitScope): Promise<NextResponse | null> => {
  const { allowed, retryAfterSeconds } = await checkRateLimit(key, scope)
  return allowed ? null : tooManyRequests(retryAfterSeconds)
}

/** Wraps a route handler with a per-IP limit; the handler is not called when blocked. */
export const withRateLimit =
  <Req extends Request>(scope: RateLimitScope, handler: (req: Req) => Promise<Response>) =>
  async (req: Req): Promise<Response> =>
    (await enforceRateLimit(getClientIp(req), scope)) ?? handler(req)

/**
 * Per-IP limit for Auth.js credential sign-in. next-auth/react's signIn() reads
 * `new URL(data.url).searchParams.get('error')`, so the 429 body must carry an
 * absolute `url` — a plain `{ error }` body would throw in the browser.
 */
export const enforceSignInRateLimit = async (req: Request): Promise<NextResponse | null> => {
  const { allowed, retryAfterSeconds } = await checkRateLimit(getClientIp(req), 'signIn')
  if (allowed) return null

  const url = new URL(AUTH_ERROR_PATH, req.url)
  url.searchParams.set('error', SIGN_IN_RATE_LIMITED_ERROR)
  // Surfaces as `result.code`, so the page can say how long to wait.
  url.searchParams.set('code', String(retryAfterSeconds))
  return tooManyRequests(retryAfterSeconds, { url: url.toString() })
}
