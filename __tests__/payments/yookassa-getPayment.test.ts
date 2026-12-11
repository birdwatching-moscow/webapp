import { describe, it, expect, vi, beforeEach } from 'vitest'

// SC-B10: getPayment returns the provider amount (needed for the mismatch check).

const { httpGet, axiosCreate } = vi.hoisted(() => {
  const get = vi.fn()
  return { httpGet: get, axiosCreate: vi.fn(() => ({ get, post: vi.fn() })) }
})

vi.mock('axios', () => ({ default: { create: axiosCreate } }))

import { liveClient } from '@/lib/payments/yookassa/live'
import { stubClient } from '@/lib/payments/yookassa/stub'

beforeEach(() => {
  httpGet.mockReset()
})

describe('liveClient.getPayment — amount (SC-B10)', () => {
  it('parses amount.value "1500.00" into amountKopecks 150000', async () => {
    httpGet.mockResolvedValue({
      status: 200,
      data: { id: 'pay-1', status: 'succeeded', amount: { value: '1500.00', currency: 'RUB' } },
    })
    await expect(liveClient.getPayment('pay-1')).resolves.toMatchObject({
      id: 'pay-1',
      status: 'succeeded',
      amountKopecks: 150000,
    })
    expect(httpGet).toHaveBeenCalledWith('/payments/pay-1')
  })

  it('parses kopecks precisely ("99.90" → 9990)', async () => {
    httpGet.mockResolvedValue({ status: 200, data: { id: 'pay-2', status: 'succeeded', amount: { value: '99.90', currency: 'RUB' } } })
    await expect(liveClient.getPayment('pay-2')).resolves.toMatchObject({ amountKopecks: 9990 })
  })

  it('leaves amountKopecks undefined when the provider sends no amount', async () => {
    httpGet.mockResolvedValue({ status: 200, data: { id: 'pay-3', status: 'pending' } })
    const result = await liveClient.getPayment('pay-3')
    expect(result.amountKopecks).toBeUndefined()
  })

  it('throws with status 429 on a rate-limited response', async () => {
    httpGet.mockResolvedValue({ status: 429, data: {} })
    await expect(liveClient.getPayment('pay-4')).rejects.toMatchObject({ status: 429 })
  })
})

describe('stubClient.getPayment (SC-B10)', () => {
  it('still returns pending and makes no network call', async () => {
    await expect(stubClient.getPayment('stub_1')).resolves.toMatchObject({ id: 'stub_1', status: 'pending' })
    expect(httpGet).not.toHaveBeenCalled()
  })
})
