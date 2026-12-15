import { test, expect } from '../../fixtures'
import {
  CodeRateLimitedSchema,
  InvalidCsrfSchema,
  RateLimitErrorSchema,
  RegisterResponseSchema,
  RequestLoginCodeResponseSchema,
  ValidationErrorResponseSchema,
  VerifyLoginCodeSessionSchema,
} from '../../schemas/api.schemas'
import { GUEST_STATE } from '../../support/authStates'
import { activeLoginCodes, userExists } from '../../support/db'
import { uniqueEmail } from '../../support/isolation'

// e2e-p1 SC23. Guest; every test has its own IP, so each per-IP budget below starts empty.

const REQUEST_CODE = '/api/auth/request-login-code'
const REGISTER = '/api/auth/register'
const VERIFY_LOGIN_CODE = '/api/auth/verify-login-code'
const SEND_CODE_LIMIT = 5
const EMAIL_CODE_LIMIT = 3

test.use({ storageState: GUEST_STATE })

test.describe('POST /api/auth/request-login-code', () => {
  test('answers an unknown email like a known one, and stores no code', async ({ request, db }) => {
    const email = uniqueEmail('unknown')
    const res = await request.post(REQUEST_CODE, { data: { email } })

    expect(res.status()).toBe(200)
    const result = RequestLoginCodeResponseSchema.safeParse(await res.json())
    expect(result.success, 'Response does not match schema').toBe(true)
    expect(result.data?.registered).toBe(false)
    expect(await activeLoginCodes(db, email)).toHaveLength(0)
  })

  for (const [name, body] of [['an invalid email', { email: 'not-an-email' }], ['no email', {}]] as const) {
    test(`returns 400 for ${name}`, async ({ request }) => {
      const res = await request.post(REQUEST_CODE, { data: body })

      expect(res.status()).toBe(400)
      const result = ValidationErrorResponseSchema.safeParse(await res.json())
      expect(result.success, 'Response does not match schema').toBe(true)
      expect(result.data?.issues).toHaveProperty('email')
    })
  }

  test(`limits one address to ${SEND_CODE_LIMIT} code requests a minute`, async ({ request }) => {
    for (let i = 0; i < SEND_CODE_LIMIT; i++) {
      const res = await request.post(REQUEST_CODE, { data: { email: uniqueEmail('ip-limit') } })
      expect(res.status(), `request ${i + 1}`).toBe(200)
    }

    const limited = await request.post(REQUEST_CODE, { data: { email: uniqueEmail('ip-limit') } })
    expect(limited.status()).toBe(429)
    expect(RateLimitErrorSchema.safeParse(await limited.json()).success, 'Response does not match schema').toBe(true)
    expect(Number(limited.headers()['retry-after'])).toBeGreaterThan(0)
  })

  test(`limits one email to ${EMAIL_CODE_LIMIT} codes a minute`, async ({ request }) => {
    const email = uniqueEmail('email-limit')
    for (let i = 0; i < EMAIL_CODE_LIMIT; i++) {
      const res = await request.post(REQUEST_CODE, { data: { email } })
      expect(res.status(), `request ${i + 1}`).toBe(200)
    }

    const limited = await request.post(REQUEST_CODE, { data: { email } })
    expect(limited.status()).toBe(429)
    const result = CodeRateLimitedSchema.safeParse(await limited.json())
    expect(result.success, 'Response does not match schema').toBe(true)
  })
})

test.describe('POST /api/auth/register', () => {
  test('sends a code to a new email without creating the user', async ({ request, db }) => {
    const email = uniqueEmail('register-api')
    const res = await request.post(REGISTER, { data: { email, name: 'E2E Register' } })

    expect(res.status()).toBe(200)
    const result = RegisterResponseSchema.safeParse(await res.json())
    expect(result.success, 'Response does not match schema').toBe(true)
    expect(await userExists(db, email)).toBe(false)
  })

  test('returns 400 for an empty name', async ({ request }) => {
    const res = await request.post(REGISTER, { data: { email: uniqueEmail('register-api'), name: '' } })

    expect(res.status()).toBe(400)
    const result = ValidationErrorResponseSchema.safeParse(await res.json())
    expect(result.success, 'Response does not match schema').toBe(true)
    expect(result.data?.issues).toHaveProperty('name')
  })
})

test.describe('POST /api/auth/verify-login-code', () => {
  test('refuses a request without a CSRF token', async ({ request }) => {
    const res = await request.post(VERIFY_LOGIN_CODE, { data: { email: uniqueEmail('csrf'), code: '0000' } })

    expect(res.status()).toBe(403)
    expect(InvalidCsrfSchema.safeParse(await res.json()).success, 'Response does not match schema').toBe(true)
  })

  test('refuses a CSRF token issued for another email', async ({ request }) => {
    const issued = await request.post(REQUEST_CODE, { data: { email: uniqueEmail('csrf-owner') } })
    const { csrfToken } = RequestLoginCodeResponseSchema.parse(await issued.json())

    const res = await request.post(VERIFY_LOGIN_CODE, {
      data: { email: uniqueEmail('csrf-other'), code: '0000' },
      headers: { 'x-csrf-token': csrfToken },
    })

    expect(res.status()).toBe(403)
    expect(InvalidCsrfSchema.safeParse(await res.json()).success, 'Response does not match schema').toBe(true)
  })

  test('defers a user (or unknown email) to the session sign-in', async ({ request }) => {
    const email = uniqueEmail('csrf-ok')
    const issued = await request.post(REQUEST_CODE, { data: { email } })
    const { csrfToken } = RequestLoginCodeResponseSchema.parse(await issued.json())

    const res = await request.post(VERIFY_LOGIN_CODE, {
      data: { email, code: '0000' },
      headers: { 'x-csrf-token': csrfToken },
    })

    expect(res.status()).toBe(200)
    expect(VerifyLoginCodeSessionSchema.safeParse(await res.json()).success, 'Response does not match schema').toBe(true)
  })
})
