import { test, expect } from '../../fixtures'
import {
  CheckEmailResponseSchema,
  ErrorResponseSchema,
  RateLimitErrorSchema,
} from '../../schemas/api.schemas'
import { E2E_USER } from '../../fixtures/seedData'

const ENDPOINT = '/api/auth/check-email'
const CHECK_EMAIL_LIMIT = 10

test.describe('POST /api/auth/check-email', () => {
  test('returns { registered: true } for existing email', async ({ request }) => {
    const res = await request.post(ENDPOINT, {
      data: { email: E2E_USER.email },
    })

    expect(res.status()).toBe(200)

    const result = CheckEmailResponseSchema.safeParse(await res.json())
    expect(result.success, 'Response does not match schema').toBe(true)
    expect(result.data?.registered).toBe(true)
  })

  test('returns { registered: false } for unknown email', async ({ request }) => {
    const res = await request.post(ENDPOINT, {
      data: { email: 'does-not-exist@example.com' },
    })

    expect(res.status()).toBe(200)

    const result = CheckEmailResponseSchema.safeParse(await res.json())
    expect(result.success, 'Response does not match schema').toBe(true)
    expect(result.data?.registered).toBe(false)
  })

  test('returns 400 for invalid email', async ({ request }) => {
    const res = await request.post(ENDPOINT, {
      data: { email: 'not-an-email' },
    })

    expect(res.status()).toBe(400)

    const result = ErrorResponseSchema.safeParse(await res.json())
    expect(result.success, 'Error response does not match schema').toBe(true)
  })

  test('returns 400 for missing body', async ({ request }) => {
    const res = await request.post(ENDPOINT, { data: {} })

    expect(res.status()).toBe(400)

    const result = ErrorResponseSchema.safeParse(await res.json())
    expect(result.success, 'Error response does not match schema').toBe(true)
  })

  // e2e-p1 SC24: the test has its own IP (isolateIp), so the budget is exactly the limit
  test('allows 10 checks a minute from one address, then answers 429', async ({ request }) => {
    for (let i = 0; i < CHECK_EMAIL_LIMIT; i++) {
      const res = await request.post(ENDPOINT, { data: { email: `probe${i}@example.test` } })
      expect(res.status(), `request ${i + 1}`).toBe(200)
    }

    const limited = await request.post(ENDPOINT, { data: { email: 'probe-limited@example.test' } })

    expect(limited.status()).toBe(429)
    const result = RateLimitErrorSchema.safeParse(await limited.json())
    expect(result.success, 'Rate limit response does not match schema').toBe(true)
    expect(Number(limited.headers()['retry-after'])).toBeGreaterThan(0)
  })
})
