import { test, expect } from '../../fixtures'
import {
  CheckoutErrorCodeResponseSchema,
  CheckoutSuccessResponseSchema,
  UnauthorizedResponseSchema,
  ValidationErrorResponseSchema,
} from '../../schemas/api.schemas'
import { BUY_WALK, HOLD_WALK, SOLD_OUT_WALK } from '../../fixtures/seedData'
import { GUEST_STATE, USER2_STATE } from '../../support/authStates'
import { cancelStubPayment, parseStubPaymentUrl, postCheckout } from '../../support/stubPayment'

const ENDPOINT = '/api/checkout'
const MAX_INT32 = 2_147_483_647

test.describe('POST /api/checkout as a guest', () => {
  test.use({ storageState: GUEST_STATE })

  // SC8
  test('returns 401', async ({ request }) => {
    const res = await request.post(ENDPOINT, { data: { walkId: BUY_WALK.id, quantity: 1 } })

    expect(res.status()).toBe(401)
    const result = UnauthorizedResponseSchema.safeParse(await res.json())
    expect(result.success, 'Response does not match schema').toBe(true)
  })
})

// One user, one rate-limit budget: run in order so the pacing in postCheckout stays predictable.
test.describe.serial('POST /api/checkout as a signed-in user', () => {
  test.use({ storageState: USER2_STATE })

  // SC9: [name, body, issues key]; null = the root "quantity or lineItems" error, so issues is {}
  const VALIDATION_CASES: [string, unknown, string | null][] = [
    ['empty body', {}, 'walkId'],
    ['walkId not a uuid', { walkId: 'abc', quantity: 1 }, 'walkId'],
    ['quantity without walkId', { quantity: 1 }, 'walkId'],
    ['quantity 0', { walkId: BUY_WALK.id, quantity: 0 }, 'quantity'],
    ['quantity 11', { walkId: BUY_WALK.id, quantity: 11 }, 'quantity'],
    ['quantity 1.5', { walkId: BUY_WALK.id, quantity: 1.5 }, 'quantity'],
    ['quantity as a string', { walkId: BUY_WALK.id, quantity: '2' }, 'quantity'],
    ['empty lineItems', { walkId: BUY_WALK.id, lineItems: [] }, 'lineItems'],
    [
      'six lineItems',
      { walkId: BUY_WALK.id, lineItems: Array.from({ length: 6 }, (_, i) => ({ ticketTypeId: i + 1, quantity: 1 })) },
      'lineItems',
    ],
    ['lineItem quantity 11', { walkId: BUY_WALK.id, lineItems: [{ ticketTypeId: 1, quantity: 11 }] }, 'lineItems'],
    ['lineItem ticketTypeId 0', { walkId: BUY_WALK.id, lineItems: [{ ticketTypeId: 0, quantity: 1 }] }, 'lineItems'],
    ['neither quantity nor lineItems', { walkId: BUY_WALK.id }, null],
    ['hasBinoculars not a boolean', { walkId: BUY_WALK.id, quantity: 1, hasBinoculars: 'yes' }, 'hasBinoculars'],
  ]

  for (const [name, body, key] of VALIDATION_CASES) {
    test(`returns 400 for ${name}`, async ({ request }) => {
      const res = await postCheckout(request, { data: body })

      expect(res.status()).toBe(400)
      const result = ValidationErrorResponseSchema.safeParse(await res.json())
      expect(result.success, 'Response does not match schema').toBe(true)
      if (key === null) {
        expect(result.data?.issues).toEqual({})
      } else {
        expect(result.data?.issues).toHaveProperty(key)
      }
    })
  }

  test('returns 400 for a body that is not JSON', async ({ request }) => {
    const res = await postCheckout(request, {
      data: 'not json',
      headers: { 'content-type': 'application/json' },
    })

    expect(res.status()).toBe(400)
    const result = ValidationErrorResponseSchema.safeParse(await res.json())
    expect(result.success, 'Response does not match schema').toBe(true)
  })

  // SC6
  test('returns 409 CAPACITY_EXCEEDED for a sold-out walk', async ({ request }) => {
    const res = await postCheckout(request, { data: { walkId: SOLD_OUT_WALK.id, quantity: 1 } })

    expect(res.status()).toBe(409)
    const result = CheckoutErrorCodeResponseSchema.safeParse(await res.json())
    expect(result.success, 'Response does not match schema').toBe(true)
    expect(result.data?.code).toBe('CAPACITY_EXCEEDED')
  })

  test('returns 409 CAPACITY_EXCEEDED for more tickets than the walk has', async ({ request }) => {
    const res = await postCheckout(request, { data: { walkId: HOLD_WALK.id, quantity: HOLD_WALK.capacity + 1 } })

    expect(res.status()).toBe(409)
    const result = CheckoutErrorCodeResponseSchema.safeParse(await res.json())
    expect(result.success, 'Response does not match schema').toBe(true)
    expect(result.data?.code).toBe('CAPACITY_EXCEEDED')
  })

  test('returns 400 INVALID_TICKET_TYPE for a ticket type of no such walk', async ({ request }) => {
    const res = await postCheckout(request, {
      data: { walkId: BUY_WALK.id, lineItems: [{ ticketTypeId: MAX_INT32, quantity: 1 }] },
    })

    expect(res.status()).toBe(400)
    const result = CheckoutErrorCodeResponseSchema.safeParse(await res.json())
    expect(result.success, 'Response does not match schema').toBe(true)
    expect(result.data?.code).toBe('INVALID_TICKET_TYPE')
  })

  // SC10
  test('returns the order id and the signed stub payment', async ({ request }) => {
    const res = await postCheckout(request, { data: { walkId: BUY_WALK.id, quantity: 1 } })

    expect(res.status()).toBe(200)
    const result = CheckoutSuccessResponseSchema.safeParse(await res.json())
    expect(result.success, 'Response does not match schema').toBe(true)
    const { orderId, payment } = result.data!
    expect(payment.mode).toBe('stub')
    expect(payment.params.Shp_orderId).toBe(orderId)
    expect(payment.params.OutSum).toBe('1500.00')
    if (!payment.stubUrl) throw new Error('stub mode must return payment.stubUrl')

    const stub = parseStubPaymentUrl(payment.stubUrl)
    expect(stub).toEqual({ invId: payment.params.InvId, orderId, amount: '1500.00' })

    await cancelStubPayment(request, stub)
  })
})
