import { test, expect } from '../../fixtures'
import {
  CheckoutErrorCodeResponseSchema,
  CheckoutSuccessResponseSchema,
  OrderStatusResponseSchema,
} from '../../schemas/api.schemas'
import { ADULT_TICKET, HOLD_WALK } from '../../fixtures/seedData'
import {
  cancelStubPayment,
  parseStubPaymentUrl,
  postCheckout,
  type StubPayment,
} from '../../support/stubPayment'

// SC3, SC4 on the hold walk (capacity 1, never paid for). Every order a test opens is
// cancelled afterwards, also when the test fails, so the next test (or retry) finds the seat free.

const STATUS_TIMEOUT_MS = 15_000 // the modal polls the order every 2 s
const HOLD_ONE = { data: { walkId: HOLD_WALK.id, quantity: 1 } }

let opened: StubPayment[] = []

const stubPaymentOf = (body: unknown): StubPayment => {
  const { payment } = CheckoutSuccessResponseSchema.parse(body)
  if (!payment.stubUrl) throw new Error('stub mode must return payment.stubUrl')
  return parseStubPaymentUrl(payment.stubUrl)
}

test.afterEach(async ({ request }) => {
  for (const payment of opened) await cancelStubPayment(request, payment)
  opened = []
})

test('a declined payment shows the failure and releases the seat', async ({
  page,
  walkPage,
  checkoutModal,
  stubPaymentPage,
  profilePage,
}) => {
  await walkPage.goto(HOLD_WALK.slug)
  await walkPage.setQuantity(ADULT_TICKET, 1)
  await walkPage.buyButton.click()
  await checkoutModal.payButton.click()
  const payment = await stubPaymentPage.waitForPayment()
  opened.push(payment)

  // While the order waits for payment, its seat is held
  const held = await postCheckout(page.request, HOLD_ONE)
  expect(held.status()).toBe(409)
  expect(CheckoutErrorCodeResponseSchema.parse(await held.json()).code).toBe('CAPACITY_EXCEEDED')

  await stubPaymentPage.cancelButton.click()

  await expect(checkoutModal.failedMessage).toBeVisible({ timeout: STATUS_TIMEOUT_MS })

  const order = await page.request.get(`/api/orders/${payment.orderId}`)
  expect(OrderStatusResponseSchema.parse(await order.json()).status).toBe('FAILED')

  await profilePage.goto()
  await expect(profilePage.heading).toBeVisible()
  await expect(profilePage.walkCard(HOLD_WALK.title)).toHaveCount(0)

  // The seat is free again
  const again = await postCheckout(page.request, HOLD_ONE)
  expect(again.status()).toBe(200)
  opened.push(stubPaymentOf(await again.json()))
})

test('a walk that filled up meanwhile closes the modal and says so', async ({ page, walkPage, checkoutModal }) => {
  await walkPage.goto(HOLD_WALK.slug)
  expect(await walkPage.spotsLeft()).toBe(1)
  await walkPage.setQuantity(ADULT_TICKET, 1)

  // Someone else takes the last seat after the page was loaded
  const hold = await postCheckout(page.request, HOLD_ONE)
  expect(hold.status()).toBe(200)
  opened.push(stubPaymentOf(await hold.json()))

  await walkPage.buyButton.click()
  await checkoutModal.payButton.click()

  await expect(checkoutModal.dialog).toBeHidden()
  await expect(walkPage.capacityError).toBeVisible()
  await expect(page).toHaveURL((url) => url.pathname === `/walks/${HOLD_WALK.slug}`)
})
