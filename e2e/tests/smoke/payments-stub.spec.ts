import { test, expect } from '../../fixtures'

// SC1 / robokassa-payment SC44: the stub payment flow is wired on this server. Read-only: nothing is created.
// The ResultURL probe sends no payment parameters: the app logs that at warning level only, so no
// alert email fires after every deploy.

const RESULT_URL = '/api/payments/robokassa/result'
const HTTP_BAD_REQUEST = 400

test.describe('Stub payments wiring', () => {
  test('the stub payment page is served (ROBOKASSA_MODE=stub)', async ({ request }) => {
    const res = await request.get('/dev/robokassa/1?orderId=x&amount=1.00')
    expect(res.status(), 'ROBOKASSA_MODE is not stub on this server').toBe(200)
  })

  test('the ResultURL accepts calls from outside Robokassa (ROBOKASSA_VERIFY_IP=false)', async ({ request }) => {
    const res = await request.post(RESULT_URL, { form: {} })
    expect(res.status(), 'ROBOKASSA_VERIFY_IP is not false on this server').not.toBe(403)
    expect(res.status()).toBe(HTTP_BAD_REQUEST)
  })
})
