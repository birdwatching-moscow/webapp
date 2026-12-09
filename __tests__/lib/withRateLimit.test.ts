import { describe, it, expect, vi, beforeEach } from 'vitest'

// SC11–SC14: the shared 429 helpers that replace the copy-pasted blocks in each route.

const { checkRateLimitMock } = vi.hoisted(() => ({ checkRateLimitMock: vi.fn() }))
vi.mock('@/lib/rateLimit', () => ({ checkRateLimit: checkRateLimitMock }))

import { withRateLimit, enforceRateLimit } from '@/lib/api/withRateLimit'

const TOO_MANY_REQUESTS = 429
const RETRY_AFTER_SECONDS = 42
const ALLOWED = { allowed: true, retryAfterSeconds: 0 }
const BLOCKED = { allowed: false, retryAfterSeconds: RETRY_AFTER_SECONDS }

const request = (headers: Record<string, string> = {}) =>
  new Request('http://localhost/api/x', { method: 'POST', headers })

beforeEach(() => {
  vi.clearAllMocks()
  checkRateLimitMock.mockReturnValue(ALLOWED)
})

describe('withRateLimit', () => {
  it('SC11: under budget → calls the handler and returns its response unchanged', async () => {
    const handlerResponse = Response.json({ ok: true }, { status: 201 })
    const handler = vi.fn().mockResolvedValue(handlerResponse)
    const req = request({ 'x-real-ip': '1.1.1.1' })

    const res = await withRateLimit('checkEmail', handler)(req)

    expect(handler).toHaveBeenCalledWith(req)
    expect(res).toBe(handlerResponse)
  })

  it('SC12: over budget → 429 with Retry-After and standard body, handler not called', async () => {
    checkRateLimitMock.mockReturnValue(BLOCKED)
    const handler = vi.fn()

    const res = await withRateLimit('sendCode', handler)(request({ 'x-real-ip': '1.1.1.1' }))

    expect(res.status).toBe(TOO_MANY_REQUESTS)
    expect(res.headers.get('Retry-After')).toBe(String(RETRY_AFTER_SECONDS))
    expect(await res.json()).toEqual({ error: 'Too many requests' })
    expect(handler).not.toHaveBeenCalled()
  })

  it('SC13: keys by X-Real-IP and the given scope', async () => {
    await withRateLimit('verifyCode', vi.fn().mockResolvedValue(new Response()))(
      request({ 'x-real-ip': '7.7.7.7' })
    )
    expect(checkRateLimitMock).toHaveBeenCalledWith('7.7.7.7', 'verifyCode')
  })

  it('SC13: falls back to the last (trusted) X-Forwarded-For entry, not the forgeable first', async () => {
    await withRateLimit('signIn', vi.fn().mockResolvedValue(new Response()))(
      request({ 'x-forwarded-for': '6.6.6.6, 8.8.8.8' })
    )
    expect(checkRateLimitMock).toHaveBeenCalledWith('8.8.8.8', 'signIn')
  })
})

describe('enforceRateLimit', () => {
  it('SC14: returns null when allowed', async () => {
    expect(await enforceRateLimit('user-1', 'checkout')).toBeNull()
    expect(checkRateLimitMock).toHaveBeenCalledWith('user-1', 'checkout')
  })

  it('SC14: returns a 429 response with Retry-After when blocked', async () => {
    checkRateLimitMock.mockReturnValue(BLOCKED)

    const res = await enforceRateLimit('user-1', 'checkout')

    expect(res).not.toBeNull()
    expect(res!.status).toBe(TOO_MANY_REQUESTS)
    expect(res!.headers.get('Retry-After')).toBe(String(RETRY_AFTER_SECONDS))
    expect(await res!.json()).toEqual({ error: 'Too many requests' })
  })
})
