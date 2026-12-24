// @vitest-environment node
import { describe, it, expect, afterEach, vi } from 'vitest'

// Spec: dev/specs/robokassa-payment/spec.md — section 3 `stub.ts` (feeds SC43 in PR 2).

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

async function load(algorithm: 'md5' | 'sha256') {
  vi.stubEnv('APP_ENV', undefined)
  vi.stubEnv('ROBOKASSA_MODE', 'stub')
  vi.stubEnv('ROBOKASSA_HASH_ALGORITHM', algorithm)
  return {
    ...(await import('@/lib/payments/robokassa/stub')),
    ...(await import('@/lib/payments/robokassa/signature')),
  }
}

describe('buildStubCallback', () => {
  it.each(['md5', 'sha256'] as const)('%s: builds a callback that passes verifyResultSignature with the stub password #2', async (algorithm) => {
    const { buildStubCallback, verifyResultSignature, ROBOKASSA_STUB_PASSWORD2 } = await load(algorithm)
    const callback = buildStubCallback({ invId: BigInt(42), orderId: 'order-uuid', amountKopecks: 150000 })
    expect(verifyResultSignature(callback, ROBOKASSA_STUB_PASSWORD2)).toBe(true)
  })

  it('imitates a live callback: 6-decimal OutSum, InvId as string, Shp_orderId', async () => {
    const { buildStubCallback } = await load('md5')
    expect(buildStubCallback({ invId: BigInt(42), orderId: 'order-uuid', amountKopecks: 150000 })).toMatchObject({
      OutSum: '1500.000000',
      InvId: '42',
      Shp_orderId: 'order-uuid',
    })
  })

  it('is not signed with password #1', async () => {
    const { buildStubCallback, verifyResultSignature, ROBOKASSA_STUB_PASSWORD1 } = await load('md5')
    const callback = buildStubCallback({ invId: BigInt(42), orderId: 'order-uuid', amountKopecks: 150000 })
    expect(verifyResultSignature(callback, ROBOKASSA_STUB_PASSWORD1)).toBe(false)
  })
})
