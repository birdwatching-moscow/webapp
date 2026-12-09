import { describe, it, expect, vi, beforeEach } from 'vitest'

const { applyPaymentResultMock, log } = vi.hoisted(() => ({
  applyPaymentResultMock: vi.fn(),
  log: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

const ALLOWED_IP = '185.71.76.0'
const BLOCKED_IP = '1.2.3.4'

vi.mock('@/lib/payments/applyPaymentResult', () => ({ applyPaymentResult: applyPaymentResultMock }))
vi.mock('@/lib/payments/yookassa/allowlist', () => ({ YOOKASSA_IP_ALLOWLIST: [ALLOWED_IP] }))
vi.mock('@/lib/appLogger', () => ({ createAppLogger: () => log }))

import { POST } from '@/app/api/payments/yookassa/webhook/route'

const notification = {
  type: 'notification',
  event: 'payment.succeeded',
  object: { id: 'pay-abc', status: 'succeeded', amount: { value: '1500.00', currency: 'RUB' }, metadata: { orderId: 'order-1' } },
}

const request = (body: unknown, ip = ALLOWED_IP) =>
  new Request('http://localhost/api/payments/yookassa/webhook', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Real-IP': ip },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })

beforeEach(() => {
  vi.clearAllMocks()
  process.env.YOOKASSA_VERIFY_IP = 'true'
  applyPaymentResultMock.mockResolvedValue(undefined)
})

describe('ЮKassa webhook — failures are logged', () => {
  it('request from a non-allowlisted IP → 403 and a warning with the IP (a burst means ЮKassa changed IPs or someone is probing)', async () => {
    const res = await POST(request(notification, BLOCKED_IP))
    expect(res.status).toBe(403)
    expect(log.warn).toHaveBeenCalledWith('webhook from non-allowlisted IP', { ip: BLOCKED_IP })
    expect(log.error).not.toHaveBeenCalled()
  })

  it('malformed notification from an allowed IP → 400 and an error (payments would be silently ignored)', async () => {
    const res = await POST(request({ type: 'notification', event: 'payment.succeeded', object: { id: 'pay-abc' } }))
    expect(res.status).toBe(400)
    expect(log.error).toHaveBeenCalledTimes(1)
    expect(log.error.mock.calls[0][0]).toBe('webhook notification failed validation')
  })

  it('non-JSON body from an allowed IP → 400 and an error', async () => {
    const res = await POST(request('not json'))
    expect(res.status).toBe(400)
    expect(log.error).toHaveBeenCalledTimes(1)
  })

  it('processing throws (e.g. DB down) → 500 so ЮKassa retries, and an error naming the payment', async () => {
    applyPaymentResultMock.mockRejectedValue(new Error('db down'))
    const res = await POST(request(notification))
    expect(res.status).toBe(500)
    expect(log.error).toHaveBeenCalledTimes(1)
    const [msg, ctx] = log.error.mock.calls[0] as [string, Record<string, unknown>]
    expect(msg).toContain('pay-abc')
    expect(ctx).toMatchObject({ paymentId: 'pay-abc', event: 'payment.succeeded' })
  })

  it('valid notification → 200 and nothing logged at warn/error', async () => {
    const res = await POST(request(notification))
    expect(res.status).toBe(200)
    expect(log.warn).not.toHaveBeenCalled()
    expect(log.error).not.toHaveBeenCalled()
  })
})
