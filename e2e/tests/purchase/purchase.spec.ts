import { test, expect } from '../../fixtures'
import { CHECKOUT_LABELS } from '@/lib/checkout-labels'
import { CheckoutSuccessResponseSchema, OrderStatusResponseSchema } from '../../schemas/api.schemas'
import { ADULT_TICKET, BUY_WALK, CHILD_TICKET } from '../../fixtures/seedData'

// SC2: 2 × Взрослый (1500 ₽, the walk price) + 1 × Детский (500 ₽) = 3500 ₽.
// ru-RU groups thousands with a no-break space, which \s matches.
const TOTAL = /^3\s500\s₽$/
const BOUGHT = 3
const RETURN_TIMEOUT_MS = 15_000

test('buys tickets of two types and pays on the stub page', async ({
  page,
  walkPage,
  checkoutModal,
  stubPaymentPage,
  checkoutReturnPage,
  profilePage,
}) => {
  await walkPage.goto(BUY_WALK.slug)
  const spotsBefore = await walkPage.spotsLeft()

  await walkPage.setQuantity(ADULT_TICKET, 2)
  await walkPage.setQuantity(CHILD_TICKET, 1)
  await expect(walkPage.total).toHaveText(TOTAL)
  await walkPage.buyButton.click()

  await expect(checkoutModal.dialog).toContainText(BUY_WALK.title)
  await expect(checkoutModal.dialog).toContainText(`${ADULT_TICKET} — 2, ${CHILD_TICKET} — 1`)
  await expect(checkoutModal.total).toHaveText(TOTAL)

  // The browser leaves for the stub page right after the response, taking its body along:
  // capture it on the way through instead of reading it afterwards.
  let checkoutStatus = 0
  let checkoutBody: unknown
  await page.route('**/api/checkout', async (route) => {
    const res = await route.fetch()
    checkoutStatus = res.status()
    checkoutBody = await res.json()
    await route.fulfill({ response: res })
  })
  await checkoutModal.payButton.click()

  const payment = await stubPaymentPage.waitForRedirect()
  expect(checkoutStatus).toBe(200)
  const checkout = CheckoutSuccessResponseSchema.parse(checkoutBody)
  expect(payment.orderId).toBe(checkout.orderId)
  expect(payment.amount).toBe('3500.00')

  await stubPaymentPage.payButton.click()
  await expect(stubPaymentPage.status).toHaveText(CHECKOUT_LABELS.devStub.result)

  await checkoutReturnPage.goto(checkout.orderId)
  await expect(checkoutReturnPage.message).toHaveText(CHECKOUT_LABELS.return.success, { timeout: RETURN_TIMEOUT_MS })

  const order = await page.request.get(`/api/orders/${checkout.orderId}`)
  expect(order.status()).toBe(200)
  expect(OrderStatusResponseSchema.parse(await order.json()).status).toBe('PAID')

  await walkPage.goto(BUY_WALK.slug)
  expect(await walkPage.spotsLeft()).toBe(spotsBefore - BOUGHT)

  await profilePage.goto()
  await expect(profilePage.walkCard(BUY_WALK.title)).toHaveAttribute('href', /^\/tickets\/[0-9a-f-]{36}$/)
})
