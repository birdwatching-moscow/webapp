import { test, expect } from '../../fixtures'
import { E2E_EXPEDITION, MISSING_ID } from '../../fixtures/seedData'
import {
  ExpeditionNotFoundSchema,
  HoneypotAckSchema,
  RateLimitErrorSchema,
  RequestCreatedSchema,
  ValidationErrorResponseSchema,
} from '../../schemas/api.schemas'
import { GUEST_STATE } from '../../support/authStates'
import { requestCount } from '../../support/db'
import { uniqueEmail } from '../../support/isolation'

// e2e-p1 SC20–SC22. Guest; every test has its own IP, so each makes at most 3 posts (the contact
// limit is 3 per 10 minutes per IP) except the limit test itself. No CSRF token or captcha exists.

const ENDPOINT = '/api/requests'
const CONTACT_LIMIT = 3
const MAX_RETRY_AFTER_SECONDS = 600

test.use({ storageState: GUEST_STATE })

const valid = (type: string) => ({
  type,
  name: 'E2E Request',
  email: uniqueEmail(type.toLowerCase().replace('_', '-')),
  message: 'Проверка формы.',
})

test.describe('valid requests', () => {
  for (const type of ['CERTIFICATE', 'PRIVATE_WALK', 'PRIVATE_CONSULTATION', 'PRIVATE_LECTURE']) {
    test(`stores a ${type} request`, async ({ request }) => {
      const res = await request.post(ENDPOINT, { data: valid(type) })

      expect(res.status()).toBe(201)
      expect(RequestCreatedSchema.safeParse(await res.json()).success, 'Response does not match schema').toBe(true)
    })
  }

  test('stores an EXPEDITION request without a message', async ({ request }) => {
    const res = await request.post(ENDPOINT, {
      data: { ...valid('EXPEDITION'), expeditionId: E2E_EXPEDITION.id, message: '', isWaitlist: true },
    })

    expect(res.status()).toBe(201)
    expect(RequestCreatedSchema.safeParse(await res.json()).success, 'Response does not match schema').toBe(true)
  })

  test('answers a filled honeypot like a success, and stores nothing', async ({ request, db }) => {
    const body = { ...valid('CERTIFICATE'), _hp: 'filled by a bot' }
    const res = await request.post(ENDPOINT, { data: body })

    expect(res.status()).toBe(201)
    expect(HoneypotAckSchema.safeParse(await res.json()).success, 'Response does not match schema').toBe(true)
    expect(await requestCount(db, body.email)).toBe(0)
  })
})

test.describe('invalid requests', () => {
  // [name, body, issues key]; null = an error that is not about one field
  const CASES: [string, unknown, string | null][] = [
    ['an empty body', {}, 'type'],
    ['an unknown type', { ...valid('CERTIFICATE'), type: 'SPAM' }, 'type'],
    ['no name', { ...valid('CERTIFICATE'), name: undefined }, 'name'],
    ['a 51-character name', { ...valid('CERTIFICATE'), name: 'x'.repeat(51) }, 'name'],
    ['an invalid email', { ...valid('CERTIFICATE'), email: 'not-an-email' }, 'email'],
    ['a 255-character email', { ...valid('CERTIFICATE'), email: `${'x'.repeat(242)}@example.test` }, 'email'],
    ['a CERTIFICATE without a message', { ...valid('CERTIFICATE'), message: '' }, 'message'],
    ['a PRIVATE_WALK without a message', { ...valid('PRIVATE_WALK'), message: '' }, 'message'],
    ['a PRIVATE_CONSULTATION without a message', { ...valid('PRIVATE_CONSULTATION'), message: '' }, 'message'],
    ['a PRIVATE_LECTURE without a message', { ...valid('PRIVATE_LECTURE'), message: '' }, 'message'],
    ['a 2001-character message', { ...valid('CERTIFICATE'), message: 'x'.repeat(2001) }, 'message'],
    ['an extra field', { ...valid('CERTIFICATE'), phone: '+7 900 000-00-00' }, null],
    ['an expedition id that is not a uuid', { ...valid('EXPEDITION'), expeditionId: 'abc' }, 'expeditionId'],
    ['isWaitlist that is not a boolean', { ...valid('EXPEDITION'), isWaitlist: 'yes' }, 'isWaitlist'],
  ]

  for (const [name, body, key] of CASES) {
    test(`returns 400 for ${name}`, async ({ request }) => {
      const res = await request.post(ENDPOINT, { data: body })

      expect(res.status()).toBe(400)
      const result = ValidationErrorResponseSchema.safeParse(await res.json())
      expect(result.success, 'Response does not match schema').toBe(true)
      if (key !== null) expect(result.data?.issues).toHaveProperty(key)
    })
  }

  test('returns 400 for a body that is not JSON', async ({ request }) => {
    const res = await request.post(ENDPOINT, { data: 'not json', headers: { 'content-type': 'application/json' } })

    expect(res.status()).toBe(400)
    expect(ValidationErrorResponseSchema.safeParse(await res.json()).success, 'Response does not match schema').toBe(true)
  })

  test('returns 404 for an expedition that does not exist', async ({ request }) => {
    const res = await request.post(ENDPOINT, { data: { ...valid('EXPEDITION'), expeditionId: MISSING_ID } })

    expect(res.status()).toBe(404)
    expect(ExpeditionNotFoundSchema.safeParse(await res.json()).success, 'Response does not match schema').toBe(true)
  })
})

test(`limits one address to ${CONTACT_LIMIT} requests, before any validation`, async ({ request }) => {
  for (let i = 0; i < CONTACT_LIMIT; i++) {
    const res = await request.post(ENDPOINT, { data: { ...valid('CERTIFICATE'), _hp: 'filled' } })
    expect(res.status(), `request ${i + 1}`).toBe(201)
  }

  const limited = await request.post(ENDPOINT, { data: { ...valid('CERTIFICATE'), _hp: 'filled' } })
  expect(limited.status()).toBe(429)
  expect(RateLimitErrorSchema.safeParse(await limited.json()).success, 'Response does not match schema').toBe(true)
  const retryAfter = Number(limited.headers()['retry-after'])
  expect(retryAfter).toBeGreaterThanOrEqual(1)
  expect(retryAfter).toBeLessThanOrEqual(MAX_RETRY_AFTER_SECONDS)

  const invalid = await request.post(ENDPOINT, { data: {} })
  expect(invalid.status(), 'the limit is checked before validation').toBe(429)
})
