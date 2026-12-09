import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { NextRequest } from 'next/server'

// SC16–SC19: routes that had no rate limit, and the removal of inline 429 blocks.

const { checkRateLimitMock, prismaMock, sendMailMock, authPostMock, authGetMock } = vi.hoisted(() => ({
  checkRateLimitMock: vi.fn(),
  prismaMock: {
    user: { findFirst: vi.fn(), update: vi.fn() },
    passwordResetToken: { findUnique: vi.fn(), deleteMany: vi.fn(), create: vi.fn() },
    adminLoginChallenge: { create: vi.fn() },
  },
  sendMailMock: vi.fn(),
  authPostMock: vi.fn(),
  authGetMock: vi.fn(),
}))

vi.mock('@/lib/rateLimit', () => ({ checkRateLimit: checkRateLimitMock }))
vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))
vi.mock('@/lib/mail', () => ({ sendMail: sendMailMock }))
vi.mock('@/lib/auth', () => ({ handlers: { GET: authGetMock, POST: authPostMock } }))

import { POST as requestPasswordReset } from '@/app/api/auth/8qfzgof9uev06a/request-password-reset/route'
import { POST as resetPassword } from '@/app/api/auth/8qfzgof9uev06a/reset-password/route'
import { GET as nextAuthGet, POST as nextAuthPost } from '@/app/api/auth/[...nextauth]/route'

const IP = '9.9.9.9'
const TOO_MANY_REQUESTS = 429
const RETRY_AFTER_SECONDS = 30
const ALLOWED = { allowed: true, retryAfterSeconds: 0 }
const BLOCKED = { allowed: false, retryAfterSeconds: RETRY_AFTER_SECONDS }

const jsonRequest = (url: string, body: unknown) =>
  new Request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-real-ip': IP },
    body: JSON.stringify(body),
  })

const authRequest = (pathname: string) =>
  new NextRequest(`http://localhost${pathname}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'x-real-ip': IP },
    body: new URLSearchParams({ email: 'a@b.ru', code: '123456', csrfToken: 't' }).toString(),
  })

beforeEach(() => {
  vi.clearAllMocks()
  checkRateLimitMock.mockReturnValue(BLOCKED)
  authPostMock.mockResolvedValue(Response.json({ url: 'http://localhost/' }))
})

describe('password-reset routes are rate limited (SC16)', () => {
  it('request-password-reset → 429 with Retry-After, no DB or mail', async () => {
    const res = await requestPasswordReset(
      jsonRequest('http://localhost/api/auth/8qfzgof9uev06a/request-password-reset', { email: 'admin@test.com' })
    )

    expect(res.status).toBe(TOO_MANY_REQUESTS)
    expect(res.headers.get('Retry-After')).toBe(String(RETRY_AFTER_SECONDS))
    expect(checkRateLimitMock).toHaveBeenCalledWith(IP, 'requestPasswordReset')
    expect(prismaMock.user.findFirst).not.toHaveBeenCalled()
    expect(sendMailMock).not.toHaveBeenCalled()
  })

  it('reset-password → 429 with Retry-After, no DB', async () => {
    const res = await resetPassword(
      jsonRequest('http://localhost/api/auth/8qfzgof9uev06a/reset-password', {
        token: 'rawtoken123',
        newPassword: '1234567890123456',
      })
    )

    expect(res.status).toBe(TOO_MANY_REQUESTS)
    expect(res.headers.get('Retry-After')).toBe(String(RETRY_AFTER_SECONDS))
    expect(checkRateLimitMock).toHaveBeenCalledWith(IP, 'resetPassword')
    expect(prismaMock.passwordResetToken.findUnique).not.toHaveBeenCalled()
  })

  it('request-password-reset under budget still reaches the handler', async () => {
    checkRateLimitMock.mockReturnValue(ALLOWED)
    prismaMock.user.findFirst.mockResolvedValue(null)

    const res = await requestPasswordReset(
      jsonRequest('http://localhost/api/auth/8qfzgof9uev06a/request-password-reset', { email: 'nobody@test.com' })
    )

    expect(res.status).toBe(200)
    expect(prismaMock.user.findFirst).toHaveBeenCalled()
  })
})

describe('Auth.js credential sign-in is rate limited (SC17)', () => {
  it.each(['login-code', 'credentials', 'admin-2fa'])(
    'POST /api/auth/callback/%s over budget → 429 in the shape next-auth/react expects',
    async (provider) => {
      const res = await nextAuthPost(authRequest(`/api/auth/callback/${provider}`))

      expect(res.status).toBe(TOO_MANY_REQUESTS)
      expect(res.headers.get('Retry-After')).toBe(String(RETRY_AFTER_SECONDS))
      const body = await res.json()
      // signIn({ redirect: false }) does `new URL(data.url)` — it must be an absolute URL.
      expect(new URL(body.url).searchParams.get('error')).toBe('RateLimited')
      expect(checkRateLimitMock).toHaveBeenCalledWith(IP, 'signIn')
      expect(authPostMock).not.toHaveBeenCalled()
    }
  )

  it('under budget → delegates to Auth.js and returns its response', async () => {
    checkRateLimitMock.mockReturnValue(ALLOWED)
    const authResponse = Response.json({ url: 'http://localhost/account' })
    authPostMock.mockResolvedValue(authResponse)
    const req = authRequest('/api/auth/callback/login-code')

    const res = await nextAuthPost(req)

    expect(authPostMock).toHaveBeenCalledWith(req)
    expect(res).toBe(authResponse)
  })
})

describe('other Auth.js endpoints are not rate limited (SC18)', () => {
  it('POST /api/auth/signout reaches Auth.js even when the signIn budget is spent', async () => {
    const req = authRequest('/api/auth/signout')

    await nextAuthPost(req)

    expect(authPostMock).toHaveBeenCalledWith(req)
    expect(checkRateLimitMock).not.toHaveBeenCalled()
  })

  it('GET is the Auth.js handler as-is', () => {
    expect(nextAuthGet).toBe(authGetMock)
  })
})

describe('routes use the shared helper, not inline 429 blocks (SC19)', () => {
  const ROUTES = [
    'app/api/auth/check-email/route.ts',
    'app/api/auth/request-login-code/route.ts',
    'app/api/auth/register/route.ts',
    'app/api/auth/verify-login-code/route.ts',
    'app/api/auth/verify-registration-code/route.ts',
    'app/api/auth/set-initial-password/route.ts',
    'app/api/auth/8qfzgof9uev06a/request-password-reset/route.ts',
    'app/api/auth/8qfzgof9uev06a/reset-password/route.ts',
    'app/api/auth/[...nextauth]/route.ts',
    'app/api/checkout/route.ts',
  ]
  const CHECK_RATE_LIMIT_CALL = /\bcheckRateLimit\s*\(/

  it.each(ROUTES)('%s does not call checkRateLimit directly', (file) => {
    const source = readFileSync(path.join(process.cwd(), file), 'utf8')
    expect(source).not.toMatch(CHECK_RATE_LIMIT_CALL)
    expect(source).toContain('@/lib/api/withRateLimit')
  })
})

describe('sign-in 429 carries the wait time for the UI (SC21)', () => {
  it('url has code=<retryAfterSeconds>, which signIn() returns as result.code', async () => {
    const res = await nextAuthPost(authRequest('/api/auth/callback/login-code'))

    const { url } = await res.json()
    expect(new URL(url).searchParams.get('code')).toBe(String(RETRY_AFTER_SECONDS))
  })
})
