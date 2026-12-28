// @vitest-environment node
import { describe, it, expect, afterEach, vi } from 'vitest'

// Spec: dev/specs/robokassa-payment/spec.md — SC8 (ExpirationDate), SC9 (start-payment params).

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

type Mode = 'stub' | 'test' | 'live'

async function load(mode: Mode, overrides: Record<string, string> = {}) {
  vi.stubEnv('APP_ENV', undefined)
  vi.stubEnv('ROBOKASSA_MODE', mode)
  vi.stubEnv('ROBOKASSA_HASH_ALGORITHM', 'sha256')
  vi.stubEnv('ROBOKASSA_RECEIPT_ENABLED', undefined)
  vi.stubEnv('ROBOKASSA_RECEIPT_TAX', undefined)
  if (mode !== 'stub') {
    vi.stubEnv('ROBOKASSA_MERCHANT_LOGIN', 'shop-login')
    vi.stubEnv('ROBOKASSA_PASSWORD1', 'password-one')
    vi.stubEnv('ROBOKASSA_PASSWORD2', 'password-two')
  }
  for (const [name, value] of Object.entries(overrides)) vi.stubEnv(name, value)
  const startPayment = await import('@/lib/payments/robokassa/startPayment')
  const signature = await import('@/lib/payments/robokassa/signature')
  const stub = await import('@/lib/payments/robokassa/stub')
  return { ...startPayment, ...signature, ...stub }
}

const ORDER = {
  id: '0f8b3c2e-1d4a-4f7e-9a6b-123456789abc',
  paymentInvId: BigInt('9007199254740993'), // above Number.MAX_SAFE_INTEGER: must not lose precision
  totalKopecks: 150000,
  // 21:30 UTC on 24 Dec = 00:30 on 25 Dec in Moscow (UTC+3): crosses the day boundary
  expiresAt: new Date('2026-12-24T21:30:00.000Z'),
}

const LINE_ITEMS = [{ title: 'Утро в Царицыно', quantity: 2, unitPriceKopecks: 75000 }]

const input = { order: ORDER, lineItems: LINE_ITEMS, buyerEmail: 'buyer@example.com' }

describe('buildStartPayment (SC9)', () => {
  it('returns the documented StartPayment fields', async () => {
    const { buildStartPayment } = await load('live')
    const params = buildStartPayment(input)
    expect(params).toMatchObject({
      MerchantLogin: 'shop-login',
      OutSum: '1500.00',
      InvId: '9007199254740993',
      Culture: 'ru',
      Encoding: 'utf-8',
      Email: 'buyer@example.com',
      Shp_orderId: ORDER.id,
    })
    expect(params.Description).toBe('Заказ 0f8b3c2e Утро в Царицыно')
    expect(typeof params.SignatureValue).toBe('string')
  })

  it('sends IsTest only in test mode', async () => {
    expect((await load('test')).buildStartPayment(input).IsTest).toBe('1')
    vi.resetModules()
    expect((await load('live')).buildStartPayment(input)).not.toHaveProperty('IsTest')
  })

  it('signs with the configured password #1, the Receipt and Shp_orderId', async () => {
    const { buildStartPayment, signStartPayment } = await load('live')
    const params = buildStartPayment(input)
    expect(params.Receipt).toBeDefined()
    expect(params.SignatureValue).toBe(
      signStartPayment({
        login: 'shop-login',
        outSum: '1500.00',
        invId: '9007199254740993',
        receipt: params.Receipt,
        password1: 'password-one',
        shp: { Shp_orderId: ORDER.id },
      }),
    )
  })

  it('omits the Receipt from params and signature when receipts are disabled', async () => {
    const { buildStartPayment, signStartPayment } = await load('live', { ROBOKASSA_RECEIPT_ENABLED: 'false' })
    const params = buildStartPayment(input)
    expect(params).not.toHaveProperty('Receipt')
    expect(params.SignatureValue).toBe(
      signStartPayment({
        login: 'shop-login',
        outSum: '1500.00',
        invId: '9007199254740993',
        password1: 'password-one',
        shp: { Shp_orderId: ORDER.id },
      }),
    )
  })

  it('carries the receipt for the line items', async () => {
    const { buildStartPayment } = await load('live')
    const receipt = JSON.parse(decodeURIComponent(buildStartPayment(input).Receipt ?? ''))
    expect(receipt.items).toEqual([
      { name: 'Утро в Царицыно', quantity: 2, sum: 1500, payment_method: 'full_payment', payment_object: 'service', tax: 'none' },
    ])
  })

  it('throws when the line items do not sum to the order total', async () => {
    const { buildStartPayment } = await load('live')
    expect(() => buildStartPayment({ ...input, order: { ...ORDER, totalKopecks: 1 } })).toThrow()
  })

  it('omits Email when the buyer has none', async () => {
    const { buildStartPayment } = await load('live')
    expect(buildStartPayment({ ...input, buyerEmail: '' })).not.toHaveProperty('Email')
  })

  it('stub mode signs with the fixed stub credentials', async () => {
    const { buildStartPayment, signStartPayment, ROBOKASSA_STUB_MERCHANT_LOGIN, ROBOKASSA_STUB_PASSWORD1 } = await load('stub')
    const params = buildStartPayment(input)
    expect(params.MerchantLogin).toBe(ROBOKASSA_STUB_MERCHANT_LOGIN)
    expect(params.SignatureValue).toBe(
      signStartPayment({
        login: ROBOKASSA_STUB_MERCHANT_LOGIN,
        outSum: '1500.00',
        invId: '9007199254740993',
        receipt: params.Receipt,
        password1: ROBOKASSA_STUB_PASSWORD1,
        shp: { Shp_orderId: ORDER.id },
      }),
    )
  })
})

describe('buildStartPayment ExpirationDate (SC8)', () => {
  it('is order.expiresAt in Moscow time, YYYY-MM-DDThh:mm', async () => {
    const { buildStartPayment } = await load('live')
    expect(buildStartPayment(input).ExpirationDate).toBe('2026-12-25T00:30')
  })
})
