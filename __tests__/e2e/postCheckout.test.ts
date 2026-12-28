import { describe, it, expect, vi } from 'vitest'
import { cancelStubPayment, parseStubPaymentUrl, postCheckout } from '@/e2e/support/stubPayment'

// e2e-coverage SC11: the E2E suite's checkout calls wait out the 10/min rate limit instead of failing.

const response = (status: number, headers: Record<string, string> = {}) => ({
  status: () => status,
  headers: () => headers,
})

const fakeClient = (...responses: ReturnType<typeof response>[]) => {
  const post = vi.fn()
  for (const res of responses) post.mockResolvedValueOnce(res)
  return { post }
}

const OPTIONS = { data: { walkId: 'w', quantity: 1 } }

describe('postCheckout', () => {
  it('returns the first response when it is not rate-limited, without waiting', async () => {
    const client = fakeClient(response(200))
    const sleep = vi.fn(async () => {})

    const res = await postCheckout(client, OPTIONS, { sleep })

    expect(res.status()).toBe(200)
    expect(client.post).toHaveBeenCalledTimes(1)
    expect(client.post).toHaveBeenCalledWith('/api/checkout', OPTIONS)
    expect(sleep).not.toHaveBeenCalled()
  })

  it('waits Retry-After seconds after a 429 and returns the next response', async () => {
    const client = fakeClient(response(429, { 'retry-after': '1' }), response(200))
    const sleep = vi.fn(async () => {})

    const res = await postCheckout(client, OPTIONS, { sleep })

    expect(res.status()).toBe(200)
    expect(client.post).toHaveBeenCalledTimes(2)
    expect(sleep).toHaveBeenCalledTimes(1)
    expect(sleep).toHaveBeenCalledWith(1000)
  })

  it('does not retry other errors', async () => {
    const client = fakeClient(response(409))
    const sleep = vi.fn(async () => {})

    const res = await postCheckout(client, OPTIONS, { sleep })

    expect(res.status()).toBe(409)
    expect(client.post).toHaveBeenCalledTimes(1)
  })

  it('caps the wait at 65 seconds', async () => {
    const client = fakeClient(response(429, { 'retry-after': '600' }), response(200))
    const sleep = vi.fn(async () => {})

    await postCheckout(client, OPTIONS, { sleep })

    expect(sleep).toHaveBeenCalledWith(65_000)
  })

  it('throws with the Retry-After value when still rate-limited after 2 retries', async () => {
    const limited = () => response(429, { 'retry-after': '42' })
    const client = fakeClient(limited(), limited(), limited())
    const sleep = vi.fn(async () => {})

    await expect(postCheckout(client, OPTIONS, { sleep })).rejects.toThrow(/42/)
    expect(client.post).toHaveBeenCalledTimes(3)
    expect(sleep).toHaveBeenCalledTimes(2)
  })
})

describe('parseStubPaymentUrl', () => {
  it('reads the invoice, order id and amount from the stub payment page URL', () => {
    const url = 'http://localhost:3000/dev/robokassa/101?orderId=o-1&amount=3500.00'
    expect(parseStubPaymentUrl(url)).toEqual({ invId: '101', orderId: 'o-1', amount: '3500.00' })
  })

  it('rejects a URL that is not a stub payment page', () => {
    expect(() => parseStubPaymentUrl('http://localhost:3000/walks/x')).toThrow(/stub/)
  })
})

describe('cancelStubPayment', () => {
  it('posts the invoice and order to the dev cancel route', async () => {
    const client = fakeClient(response(200))
    await cancelStubPayment(client, { invId: '101', orderId: 'o-1', amount: '3500.00' })
    expect(client.post).toHaveBeenCalledWith('/api/dev/robokassa/cancel', { data: { invId: '101', orderId: 'o-1' } })
  })

  it('throws when the cancel route refuses', async () => {
    const client = fakeClient(response(409))
    await expect(cancelStubPayment(client, { invId: '101', orderId: 'o-1', amount: '3500.00' })).rejects.toThrow(/409/)
  })
})
