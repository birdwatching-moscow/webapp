import { test, expect } from '../../fixtures'
import {
  NotFoundResponseSchema,
  OrderStatusResponseSchema,
  UnauthorizedResponseSchema,
} from '../../schemas/api.schemas'
import { FOREIGN_ORDER, MISSING_ID } from '../../fixtures/seedData'
import { GUEST_STATE, USER_STATE, USER2_STATE } from '../../support/authStates'

// SC12
const orderUrl = (id: string) => `/api/orders/${id}`

test.describe('GET /api/orders/[id] as a guest', () => {
  test.use({ storageState: GUEST_STATE })

  test('returns 401', async ({ request }) => {
    const res = await request.get(orderUrl(FOREIGN_ORDER.id))

    expect(res.status()).toBe(401)
    const result = UnauthorizedResponseSchema.safeParse(await res.json())
    expect(result.success, 'Response does not match schema').toBe(true)
  })
})

test.describe('GET /api/orders/[id] as a user who does not own the order', () => {
  test.use({ storageState: USER_STATE })

  test('returns 404 for an order that does not exist', async ({ request }) => {
    const res = await request.get(orderUrl(MISSING_ID))

    expect(res.status()).toBe(404)
    const result = NotFoundResponseSchema.safeParse(await res.json())
    expect(result.success, 'Response does not match schema').toBe(true)
  })

  test("returns the same 404 for someone else's order", async ({ request }) => {
    const missing = await request.get(orderUrl(MISSING_ID))
    const foreign = await request.get(orderUrl(FOREIGN_ORDER.id))

    expect(foreign.status()).toBe(404)
    const result = NotFoundResponseSchema.safeParse(await foreign.json())
    expect(result.success, 'Response does not match schema').toBe(true)
    expect(await foreign.json()).toEqual(await missing.json())
  })

  test('returns 404, not 500, for an id that is not a uuid', async ({ request }) => {
    const res = await request.get(orderUrl('abc'))

    expect(res.status()).toBe(404)
    const result = NotFoundResponseSchema.safeParse(await res.json())
    expect(result.success, 'Response does not match schema').toBe(true)
  })
})

test.describe('GET /api/orders/[id] as the owner', () => {
  test.use({ storageState: USER2_STATE })

  test('returns the order status', async ({ request }) => {
    const res = await request.get(orderUrl(FOREIGN_ORDER.id))

    expect(res.status()).toBe(200)
    const result = OrderStatusResponseSchema.safeParse(await res.json())
    expect(result.success, 'Response does not match schema').toBe(true)
    expect(result.data?.status).toBe('PAID')
  })
})
