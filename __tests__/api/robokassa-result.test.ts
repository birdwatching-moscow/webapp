// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'

// Spec: dev/specs/robokassa-payment/spec.md — section 5 (route table), SC16–SC28.
// The state machine itself (PAID, tickets, mail, idempotency, EXPIRED orders) is covered by
// __tests__/payments/applyPaymentResult*.test.ts; here it is mocked and its outcome drives the reply.

const { applyMock, log, envMock } = vi.hoisted(() => ({
  applyMock: vi.fn(),
  log: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
  envMock: {
    ROBOKASSA_MODE: 'live',
    ROBOKASSA_MERCHANT_LOGIN: 'shop-login',
    ROBOKASSA_PASSWORD1: 'password-one',
    ROBOKASSA_PASSWORD2: 'password-two',
    ROBOKASSA_HASH_ALGORITHM: 'md5',
    ROBOKASSA_VERIFY_IP: true,
  },
}))

vi.mock('@/lib/payments/applyPaymentResult', () => ({ applyPaymentResult: applyMock }))
vi.mock('@/lib/appLogger', () => ({ createAppLogger: () => log }))
vi.mock('@/lib/env', () => ({ env: envMock }))

import { GET, POST } from '@/app/api/payments/robokassa/result/route'
import { signResultParams } from '@/lib/payments/robokassa/signature'

const URL_BASE = 'http://localhost/api/payments/robokassa/result'
const ROBOKASSA_IP = '185.59.216.65'
const OTHER_IP = '1.2.3.4'
const ORDER_ID = '0f8b3c2e-1d4a-4f7e-9a6b-123456789abc'

/** A callback as Robokassa sends it: signed with password #2 over OutSum, InvId and every Shp_* param. */
function callback(
  { outSum = '1500.000000', invId = '101', shp = { Shp_orderId: ORDER_ID } as Record<string, string>, password2 = 'password-two' } = {},
  extra: Record<string, string> = {},
): Record<string, string> {
  return {
    OutSum: outSum,
    InvId: invId,
    ...shp,
    Fee: '0.0',
    EMail: 'buyer@example.com',
    PaymentMethod: 'BankCard',
    IncCurrLabel: 'BankCardPSR',
    SignatureValue: signResultParams({ outSum, invId, password2, shp }),
    ...extra,
  }
}

const post = (params: Record<string, string> | string, headers: Record<string, string> = { 'X-Real-IP': ROBOKASSA_IP }) =>
  POST(
    new Request(URL_BASE, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...headers },
      body: typeof params === 'string' ? params : new URLSearchParams(params).toString(),
    }),
  )

const get = (params: Record<string, string>, ip = ROBOKASSA_IP) =>
  GET(new Request(`${URL_BASE}?${new URLSearchParams(params).toString()}`, { headers: { 'X-Real-IP': ip } }))

const errorMessages = () => log.error.mock.calls.map(([msg]) => String(msg))

beforeEach(() => {
  vi.clearAllMocks()
  envMock.ROBOKASSA_VERIFY_IP = true
  envMock.ROBOKASSA_HASH_ALGORITHM = 'md5'
  applyMock.mockResolvedValue('paid')
})

describe('ResultURL — IP allowlist (SC16)', () => {
  it('a non-allowlisted IP gets 403 and a warning with the IP, nothing is applied', async () => {
    const res = await post(callback(), { 'X-Real-IP': OTHER_IP })
    expect(res.status).toBe(403)
    expect(log.warn).toHaveBeenCalledWith('robokassa result from non-allowlisted IP', { ip: OTHER_IP })
    expect(log.error).not.toHaveBeenCalled()
    expect(applyMock).not.toHaveBeenCalled()
  })

  it('a request without a client IP gets 403', async () => {
    const res = await post(callback(), {})
    expect(res.status).toBe(403)
    expect(applyMock).not.toHaveBeenCalled()
  })

  it('trusts only the last X-Forwarded-For entry (a forged leftmost Robokassa IP is rejected)', async () => {
    const res = await post(callback(), { 'X-Forwarded-For': `${ROBOKASSA_IP}, ${OTHER_IP}` })
    expect(res.status).toBe(403)
    expect(applyMock).not.toHaveBeenCalled()
  })

  it.each(['185.59.216.65', '185.59.217.65'])('accepts %s', async (ip) => {
    const res = await post(callback(), { 'X-Real-IP': ip })
    expect(res.status).toBe(200)
  })

  it('ROBOKASSA_VERIFY_IP=false skips only the IP check (the signature is still checked)', async () => {
    envMock.ROBOKASSA_VERIFY_IP = false
    expect((await post(callback(), { 'X-Real-IP': OTHER_IP })).status).toBe(200)
    expect((await post({ ...callback(), SignatureValue: '0'.repeat(32) }, { 'X-Real-IP': OTHER_IP })).status).toBe(400)
  })
})

describe('ResultURL — valid callback (SC17, SC18, SC19)', () => {
  it('POST: 200 text/plain with exactly OK<InvId>, and the payment is applied as succeeded', async () => {
    const res = await post(callback())
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toMatch(/^text\/plain/)
    expect(await res.text()).toBe('OK101')
    expect(applyMock).toHaveBeenCalledWith({ invId: BigInt(101), status: 'succeeded', amountKopecks: 150000, orderId: ORDER_ID })
  })

  it('GET with the same params behaves identically', async () => {
    const res = await get(callback())
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('OK101')
    expect(applyMock).toHaveBeenCalledWith({ invId: BigInt(101), status: 'succeeded', amountKopecks: 150000, orderId: ORDER_ID })
  })

  it.each(['1500.000000', '1500.00'])('OutSum %s (live and test format) settles 150000 kopecks', async (outSum) => {
    const res = await post(callback({ outSum }))
    expect(res.status).toBe(200)
    expect(applyMock).toHaveBeenCalledWith(expect.objectContaining({ amountKopecks: 150000 }))
  })

  it('keeps a large InvId exact (no Number conversion)', async () => {
    const res = await post(callback({ invId: '9223372036854775807' }))
    expect(await res.text()).toBe('OK9223372036854775807')
    expect(applyMock).toHaveBeenCalledWith(expect.objectContaining({ invId: BigInt('9223372036854775807') }))
  })

  it('logs nothing at warn or error for a valid callback', async () => {
    await post(callback())
    expect(log.warn).not.toHaveBeenCalled()
    expect(log.error).not.toHaveBeenCalled()
  })

  it('uses the configured hash algorithm', async () => {
    envMock.ROBOKASSA_HASH_ALGORITHM = 'sha256'
    expect((await post(callback())).status).toBe(200)
  })
})

describe('ResultURL — signature (SC20)', () => {
  it('a wrong signature gets 400 «bad sign» and an error naming the invoice', async () => {
    const res = await post({ ...callback(), SignatureValue: 'f'.repeat(32) })
    expect(res.status).toBe(400)
    expect(await res.text()).toBe('bad sign')
    expect(log.error).toHaveBeenCalledWith('robokassa result signature mismatch', { invId: '101' })
    expect(applyMock).not.toHaveBeenCalled()
  })

  it('a callback signed with password #1 is rejected', async () => {
    expect((await post(callback({ password2: 'password-one' }))).status).toBe(400)
    expect(applyMock).not.toHaveBeenCalled()
  })

  it('a changed OutSum breaks the signature', async () => {
    expect((await post({ ...callback(), OutSum: '1.000000' })).status).toBe(400)
  })

  it('an added Shp param breaks the signature', async () => {
    expect((await post({ ...callback(), Shp_extra: 'x' })).status).toBe(400)
  })
})

describe('ResultURL — malformed requests (SC21)', () => {
  it('no payment params at all (probe, scanner, smoke test): 400 and a warning only', async () => {
    const res = await post('')
    expect(res.status).toBe(400)
    expect(log.warn).toHaveBeenCalledWith('robokassa result without payment params')
    expect(log.error).not.toHaveBeenCalled()
  })

  it('a GET without params is the same probe', async () => {
    const res = await get({})
    expect(res.status).toBe(400)
    expect(log.error).not.toHaveBeenCalled()
  })

  it.each([
    [{ OutSum: '1500.000000' }],
    [{ InvId: '101', SignatureValue: 'abc' }],
    [{ OutSum: '1500.000000', InvId: '101' }],
  ])('partial params %j: 400 and an error', async (params) => {
    const res = await post(params)
    expect(res.status).toBe(400)
    expect(errorMessages()).toEqual(['robokassa result failed validation'])
    expect(applyMock).not.toHaveBeenCalled()
  })

  it.each(['0', '-1', '1.5', 'abc', '9223372036854775808', '0101'])('InvId %j: 400 and an error', async (invId) => {
    const res = await post(callback({ invId }))
    expect(res.status).toBe(400)
    expect(errorMessages()).toEqual(['robokassa result failed validation'])
    expect(applyMock).not.toHaveBeenCalled()
  })
})

describe('ResultURL — order checks (SC22, SC23)', () => {
  it('an unknown InvId still answers OK (applyPaymentResult logs «matches no order»)', async () => {
    applyMock.mockResolvedValue('no-order')
    const res = await post(callback())
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('OK101')
  })

  it('a signed callback without Shp_orderId: 400 «bad order», error, nothing applied', async () => {
    const res = await post(callback({ shp: {} }))
    expect(res.status).toBe(400)
    expect(await res.text()).toBe('bad order')
    expect(errorMessages()).toEqual(['robokassa result order mismatch: invoice 101'])
    expect(applyMock).not.toHaveBeenCalled()
  })

  it('Shp_orderId of another order: 400 «bad order» and an error', async () => {
    applyMock.mockResolvedValue('order-mismatch')
    const res = await post(callback())
    expect(res.status).toBe(400)
    expect(await res.text()).toBe('bad order')
    expect(errorMessages()).toEqual(['robokassa result order mismatch: invoice 101'])
  })
})

describe('ResultURL — amounts (SC24)', () => {
  it('an amount mismatch answers OK (the order is flagged, no retry storm)', async () => {
    applyMock.mockResolvedValue('amount-mismatch')
    const res = await post(callback({ outSum: '1.000000' }))
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('OK101')
    expect(applyMock).toHaveBeenCalledWith(expect.objectContaining({ amountKopecks: 100 }))
  })

  it.each(['10.005000', '1e3', '1,50'])('an unparseable OutSum %j answers OK, logs an error, applies nothing', async (outSum) => {
    const res = await post(callback({ outSum }))
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('OK101')
    expect(errorMessages()).toEqual(['robokassa result has invalid amount: invoice 101'])
    expect(applyMock).not.toHaveBeenCalled()
  })
})

describe('ResultURL — redelivery and failures (SC25, SC26)', () => {
  it('a redelivered callback of a paid order answers OK with no error', async () => {
    applyMock.mockResolvedValue('already-paid')
    const res = await post(callback())
    expect(await res.text()).toBe('OK101')
    expect(log.error).not.toHaveBeenCalled()
  })

  it('a processing error answers 500 (Robokassa retries) and logs an error naming the invoice', async () => {
    applyMock.mockRejectedValue(new Error('db down'))
    const res = await post(callback())
    expect(res.status).toBe(500)
    expect(await res.text()).not.toMatch(/^OK/)
    expect(log.error).toHaveBeenCalledTimes(1)
    const [msg, ctx] = log.error.mock.calls[0] as [string, Record<string, unknown>]
    expect(msg).toBe('robokassa result processing failed for invoice 101')
    expect(ctx).toMatchObject({ invId: '101', err: expect.any(Error) })
  })
})

describe('ResultURL — log privacy (SC28)', () => {
  it('no log context carries a password, the signature or a bigint', async () => {
    const valid = callback()
    await post({ ...valid, SignatureValue: 'f'.repeat(32) })
    await post(callback({ shp: {} }))
    await post(callback({ outSum: '10.005000' }))
    applyMock.mockRejectedValueOnce(new Error('db down'))
    await post(valid)
    await post({ OutSum: '1' })
    await post(valid, { 'X-Real-IP': OTHER_IP })

    const contexts = [...log.error.mock.calls, ...log.warn.mock.calls].map(([, ctx]) => ctx)
    for (const ctx of contexts) {
      const json = JSON.stringify(ctx ?? {})
      expect(json).not.toContain('password-one')
      expect(json).not.toContain('password-two')
      expect(json).not.toContain(valid.SignatureValue)
      expect(json).not.toContain('ffffffff')
    }
  })
})
