import { test, expect } from '../../fixtures'
import { CheckoutSuccessResponseSchema, OrderStatusResponseSchema } from '../../schemas/api.schemas'
import { ADULT_TICKET, BUY_WALK, CHILD_TICKET } from '../../fixtures/seedData'

// SC2: 2 × Взрослый (1500 ₽, the walk price) + 1 × Детский (500 ₽) = 3500 ₽.
// ru-RU groups thousands with a no-break space, which \s matches.
const TOTAL = /^3\s500\s₽$/
const STATUS_TIMEOUT_MS = 15_000
const BOUGHT = 3
// The modal polls the order every 2 s

test('buys tickets of two types and pays on the stub page in the modal', async ({
  page,
  walkPage,
  checkoutModal,
  stubPaymentPage,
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

  const checkoutResponse = page.waitForResponse((res) => res.url().endsWith('/api/checkout'))
  await checkoutModal.payButton.click()
  const res = await checkoutResponse
  expect(res.status()).toBe(200)
  const checkout = CheckoutSuccessResponseSchema.parse(await res.json())

  // The stub page opens inside the modal, as the Robokassa form would
  const payment = await stubPaymentPage.waitForPayment()
  expect(payment.orderId).toBe(checkout.orderId)
  expect(payment.invId).toBe(checkout.payment.params.InvId)
  expect(payment.amount).toBe('3500.00')

  await stubPaymentPage.payButton.click()
  await expect(checkoutModal.paidMessage).toBeVisible({ timeout: STATUS_TIMEOUT_MS })

  const order = await page.request.get(`/api/orders/${checkout.orderId}`)
  expect(order.status()).toBe(200)
  expect(OrderStatusResponseSchema.parse(await order.json()).status).toBe('PAID')

  await walkPage.goto(BUY_WALK.slug)
  expect(await walkPage.spotsLeft()).toBe(spotsBefore - BOUGHT)

  await profilePage.goto()
  await expect(profilePage.walkCard(BUY_WALK.title)).toHaveAttribute('href', /^\/tickets\/[0-9a-f-]{36}$/)
})
