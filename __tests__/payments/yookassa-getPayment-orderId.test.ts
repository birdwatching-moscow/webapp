import { describe, it, expect, vi, beforeEach } from 'vitest'

// Spec: dev/specs/yookassa-webhook-verification/spec.md — SC17.

const { httpGet, axiosCreate } = vi.hoisted(() => {
  const get = vi.fn()
  return { httpGet: get, axiosCreate: vi.fn(() => ({ get, post: vi.fn() })) }
})

vi.mock('axios', () => ({ default: { create: axiosCreate } }))

import { liveClient } from '@/lib/payments/yookassa/live'

beforeEach(() => {
  httpGet.mockReset()
})

describe('liveClient.getPayment — order id from metadata (SC17)', () => {
  it('maps metadata.orderId to orderId', async () => {
    httpGet.mockResolvedValue({
      status: 200,
      data: { id: 'pay-1', status: 'succeeded', amount: { value: '10.00', currency: 'RUB' }, metadata: { orderId: 'order-9' } },
    })
    await expect(liveClient.getPayment('pay-1')).resolves.toMatchObject({ orderId: 'order-9' })
  })

  it('leaves orderId undefined without metadata', async () => {
    httpGet.mockResolvedValue({ status: 200, data: { id: 'pay-2', status: 'succeeded', amount: { value: '10.00', currency: 'RUB' } } })
    expect((await liveClient.getPayment('pay-2')).orderId).toBeUndefined()
  })

  it('leaves orderId undefined when metadata has no orderId', async () => {
    httpGet.mockResolvedValue({ status: 200, data: { id: 'pay-3', status: 'succeeded', metadata: {} } })
    expect((await liveClient.getPayment('pay-3')).orderId).toBeUndefined()
  })
})
