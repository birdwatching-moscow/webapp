import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'

// Spec: dev/specs/yookassa-webhook-verification/spec.md — SC6–SC16, SC18, SC19.
// Uses the REAL allowlist (no mock), so range matching is exercised end to end.

const { applyPaymentResultMock, getPaymentMock, log, envMock } = vi.hoisted(() => ({
  applyPaymentResultMock: vi.fn(),
  getPaymentMock: vi.fn(),
  log: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
  envMock: { YOOKASSA_MODE: 'stub' as 'stub' | 'live' },
}))

vi.mock('@/lib/payments/applyPaymentResult', () => ({ applyPaymentResult: applyPaymentResultMock }))
vi.mock('@/lib/payments/yookassa', () => ({ getPayment: getPaymentMock }))
vi.mock('@/lib/appLogger', () => ({ createAppLogger: () => log }))
vi.mock('@/lib/env', () => ({ env: envMock }))

import { POST } from '@/app/api/payments/yookassa/webhook/route'

const ROOT = process.cwd()
const RANGE_IP = '185.71.76.20' // inside 185.71.76.0/27, not one of the old single addresses
const IPV6_IP = '2a02:5180::5'
const ATTACKER_IP = '6.6.6.6'
const PAYMENT_ID = 'pay-abc'
const BODY_AMOUNT_KOPECKS = 150000
const API_AMOUNT_KOPECKS = 99000

const notification = (event = 'payment.succeeded', status = 'succeeded') => ({
  type: 'notification',
  event,
  object: { id: PAYMENT_ID, status, amount: { value: '1500.00', currency: 'RUB' }, metadata: { orderId: 'order-body' } },
})

const request = (body: unknown, headers: Record<string, string> = { 'X-Real-IP': RANGE_IP }) =>
  new Request('http://localhost/api/payments/yookassa/webhook', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  })

const providerError = (status: number) =>
  Object.assign(new Error(`ЮKassa get payment failed with status ${status}`), {
    code: status >= 500 || status === 429 ? 'PROVIDER_5XX' : 'PROVIDER_4XX',
    status,
  })

const apiPayment = (status: string, extra: Record<string, unknown> = {}) => ({
  id: PAYMENT_ID, status, amountKopecks: API_AMOUNT_KOPECKS, orderId: 'order-api', ...extra,
})

beforeEach(() => {
  vi.clearAllMocks()
  process.env.YOOKASSA_VERIFY_IP = 'true'
  envMock.YOOKASSA_MODE = 'stub'
  applyPaymentResultMock.mockResolvedValue('paid')
})

describe('sender IP', () => {
  it('SC6: X-Forwarded-For with a ЮKassa IP first and an attacker IP last → 403', async () => {
    // 185.71.76.1 was also on the old single-address list, so this fails only if the leftmost entry is trusted.
    const res = await POST(request(notification(), { 'X-Forwarded-For': `185.71.76.1, ${ATTACKER_IP}` }))
    expect(res.status).toBe(403)
    expect(applyPaymentResultMock).not.toHaveBeenCalled()
  })

  it('SC7: an IP inside a ЮKassa range (not an old single address) is processed', async () => {
    const res = await POST(request(notification()))
    expect(res.status).toBe(200)
    expect(applyPaymentResultMock).toHaveBeenCalled()
  })

  it('SC7: an IPv6 address inside 2a02:5180::/32 is processed', async () => {
    const res = await POST(request(notification(), { 'X-Real-IP': IPV6_IP }))
    expect(res.status).toBe(200)
  })

  it('SC8: no IP header → 403 with the existing warning', async () => {
    const res = await POST(request(notification(), {}))
    expect(res.status).toBe(403)
    expect(log.warn).toHaveBeenCalledWith('webhook from non-allowlisted IP', expect.anything())
    expect(applyPaymentResultMock).not.toHaveBeenCalled()
  })

  it('SC8: YOOKASSA_VERIFY_IP=false skips the IP check', async () => {
    process.env.YOOKASSA_VERIFY_IP = 'false'
    const res = await POST(request(notification(), { 'X-Real-IP': ATTACKER_IP }))
    expect(res.status).toBe(200)
  })
})

describe('live mode — status confirmed with the ЮKassa API', () => {
  beforeEach(() => {
    envMock.YOOKASSA_MODE = 'live'
  })

  it('SC9: API succeeded → applyPaymentResult with the API amount and order id', async () => {
    getPaymentMock.mockResolvedValue(apiPayment('succeeded'))
    const res = await POST(request(notification()))
    expect(res.status).toBe(200)
    expect(getPaymentMock).toHaveBeenCalledWith(PAYMENT_ID)
    expect(applyPaymentResultMock).toHaveBeenCalledWith({
      paymentId: PAYMENT_ID, status: 'succeeded', amountKopecks: API_AMOUNT_KOPECKS, orderId: 'order-api',
    })
  })

  it('SC10: the body amount and order id are never used', async () => {
    getPaymentMock.mockResolvedValue(apiPayment('succeeded', { orderId: undefined }))
    await POST(request(notification()))
    const input = applyPaymentResultMock.mock.calls[0][0]
    expect(input.amountKopecks).not.toBe(BODY_AMOUNT_KOPECKS)
    expect(input.orderId).toBeUndefined()
  })

  it('SC11: event succeeded, API canceled → canceled is applied, with a warning', async () => {
    getPaymentMock.mockResolvedValue(apiPayment('canceled'))
    const res = await POST(request(notification()))
    expect(res.status).toBe(200)
    expect(applyPaymentResultMock).toHaveBeenCalledWith(expect.objectContaining({ status: 'canceled' }))
    expect(log.warn).toHaveBeenCalledWith('webhook status differs from API', {
      paymentId: PAYMENT_ID, event: 'payment.succeeded', apiStatus: 'canceled',
    })
  })

  it.each(['pending', 'waiting_for_capture'])('SC11: event succeeded, API %s → nothing applied, 200, warning', async (apiStatus) => {
    getPaymentMock.mockResolvedValue(apiPayment(apiStatus))
    const res = await POST(request(notification()))
    expect(res.status).toBe(200)
    expect(applyPaymentResultMock).not.toHaveBeenCalled()
    expect(log.warn).toHaveBeenCalledWith('webhook status differs from API', expect.objectContaining({ apiStatus }))
  })

  it('SC11: event canceled, API succeeded → succeeded is applied', async () => {
    getPaymentMock.mockResolvedValue(apiPayment('succeeded'))
    await POST(request(notification('payment.canceled', 'canceled')))
    expect(applyPaymentResultMock).toHaveBeenCalledWith(expect.objectContaining({ status: 'succeeded' }))
  })

  it('SC11: no warning when the event and the API agree', async () => {
    getPaymentMock.mockResolvedValue(apiPayment('succeeded'))
    await POST(request(notification()))
    expect(log.warn).not.toHaveBeenCalled()
  })

  it.each([
    ['5xx', providerError(503)],
    ['429', providerError(429)],
    ['401 (our credentials)', providerError(401)],
    ['network error', new Error('ECONNRESET')],
  ])('SC12/SC13: getPayment fails with %s → 500 and the existing error naming the payment', async (_label, err) => {
    getPaymentMock.mockRejectedValue(err)
    const res = await POST(request(notification()))
    expect(res.status).toBe(500)
    expect(applyPaymentResultMock).not.toHaveBeenCalled()
    expect(log.error).toHaveBeenCalledWith(`webhook processing failed for payment ${PAYMENT_ID}`, expect.anything())
  })

  it('SC13: getPayment 404 (unknown payment) → 400, a warning, no error alert', async () => {
    getPaymentMock.mockRejectedValue(providerError(404))
    const res = await POST(request(notification()))
    expect(res.status).toBe(400)
    expect(applyPaymentResultMock).not.toHaveBeenCalled()
    expect(log.warn).toHaveBeenCalledWith('webhook for unknown payment', { paymentId: PAYMENT_ID })
    expect(log.error).not.toHaveBeenCalled()
  })

  it('SC14: API succeeded without an amount → 200, one error alert, nothing applied', async () => {
    getPaymentMock.mockResolvedValue(apiPayment('succeeded', { amountKopecks: undefined }))
    const res = await POST(request(notification()))
    expect(res.status).toBe(200)
    expect(applyPaymentResultMock).not.toHaveBeenCalled()
    expect(log.error).toHaveBeenCalledTimes(1)
    expect(log.error.mock.calls[0][0]).toBe(`webhook payment has no amount: payment ${PAYMENT_ID}`)
  })

  it('SC16: duplicate delivery → 200 both times', async () => {
    getPaymentMock.mockResolvedValue(apiPayment('succeeded'))
    applyPaymentResultMock.mockResolvedValueOnce('paid').mockResolvedValueOnce('already-paid')
    expect((await POST(request(notification()))).status).toBe(200)
    expect((await POST(request(notification()))).status).toBe(200)
  })

  it('SC16: applyPaymentResult throws → 500 and the existing error', async () => {
    getPaymentMock.mockResolvedValue(apiPayment('succeeded'))
    applyPaymentResultMock.mockRejectedValue(new Error('db down'))
    const res = await POST(request(notification()))
    expect(res.status).toBe(500)
    expect(log.error).toHaveBeenCalledWith(`webhook processing failed for payment ${PAYMENT_ID}`, expect.anything())
  })

  it.each([
    ['refund.succeeded', 'succeeded'],
    ['payment.waiting_for_capture', 'waiting_for_capture'],
    ['payout.succeeded', 'succeeded'],
  ])('SC18: %s → 200, the API is not asked', async (event, status) => {
    const res = await POST(request(notification(event, status)))
    expect(res.status).toBe(200)
    expect(getPaymentMock).not.toHaveBeenCalled()
    expect(applyPaymentResultMock).not.toHaveBeenCalled()
  })
})

describe('stub mode — body trusted as before', () => {
  it('SC15: getPayment is never called and the body values are applied', async () => {
    const res = await POST(request(notification()))
    expect(res.status).toBe(200)
    expect(getPaymentMock).not.toHaveBeenCalled()
    expect(applyPaymentResultMock).toHaveBeenCalledWith({
      paymentId: PAYMENT_ID, status: 'succeeded', amountKopecks: BODY_AMOUNT_KOPECKS, orderId: 'order-body',
    })
  })

  it('SC16: duplicate delivery → 200 both times', async () => {
    expect((await POST(request(notification()))).status).toBe(200)
    expect((await POST(request(notification()))).status).toBe(200)
  })
})

describe('SC19: docs and alert messages', () => {
  const read = (file: string) => readFileSync(path.join(ROOT, file), 'utf8')

  it('dev/infrastructure.md no longer warns about the webhook, but keeps the receipts warning', () => {
    const text = read('dev/infrastructure.md')
    expect(text).not.toContain('Webhook IP allowlist is incomplete')
    expect(text).not.toContain('Webhook does not confirm the payment status')
    expect(text).toContain('Receipts are not settled yet')
  })

  it.each([
    ['docs/developer-guide.en.md', 'two webhook issues'],
    ['docs/developer-guide.ru.md', 'две проблемы webhook'],
  ])('%s no longer lists the webhook issues', (file, phrase) => {
    expect(read(file)).not.toContain(phrase)
  })

  it('the webhook keeps the log messages BetterStack alerts match on', () => {
    const source = read('app/api/payments/yookassa/webhook/route.ts')
    for (const message of ['webhook from non-allowlisted IP', 'webhook notification failed validation', 'webhook processing failed for payment']) {
      expect(source).toContain(message)
    }
  })
})
