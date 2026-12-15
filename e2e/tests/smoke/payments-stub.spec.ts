import { test, expect } from '../../fixtures'
import { WebhookAckSchema } from '../../schemas/api.schemas'

// SC1: the stub payment flow is wired on this server. Read-only: nothing is created.
// The webhook probe uses an event the app only logs at info level; an invalid body would be
// logged as an error and fire an alert email after every deploy.

const WEBHOOK = '/api/payments/yookassa/webhook'

const SMOKE_NOTIFICATION = {
  type: 'notification',
  event: 'e2e.smoke',
  object: { id: 'stub_smoke', status: 'pending', amount: { value: '0.00', currency: 'RUB' } },
}

test.describe('Stub payments wiring', () => {
  test('the stub payment page is served (YOOKASSA_MODE=stub)', async ({ request }) => {
    const res = await request.get('/dev/yookassa/stub_smoke?orderId=x&amount=1.00')
    expect(res.status(), 'YOOKASSA_MODE is not stub on this server').toBe(200)
  })

  test('the webhook accepts calls from the browser (YOOKASSA_VERIFY_IP=false)', async ({ request }) => {
    const res = await request.post(WEBHOOK, { data: SMOKE_NOTIFICATION })
    expect(res.status(), 'YOOKASSA_VERIFY_IP is not false on this server').not.toBe(403)
    expect(res.status()).toBe(200)
    expect(WebhookAckSchema.safeParse(await res.json()).success, 'Webhook response does not match schema').toBe(true)
  })
})
