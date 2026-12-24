// @vitest-environment node
import { describe, it, expect, afterEach, vi } from 'vitest'

// Spec: dev/specs/robokassa-payment/spec.md — SC3, SC4 (and the OpStateExt signature of SC33).
// Expected digests were computed once with node:crypto from the documented base strings
// (shown next to each constant) and are hard-coded here on purpose.

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

async function loadSignature(algorithm: 'md5' | 'sha256' = 'md5') {
  vi.stubEnv('ROBOKASSA_HASH_ALGORITHM', algorithm)
  vi.stubEnv('APP_ENV', undefined)
  return import('@/lib/payments/robokassa/signature')
}

// URL-encoded compact JSON of {"items":[{"name":"Прогулка","quantity":1,"sum":11,"payment_method":"full_payment","payment_object":"service","tax":"none"}]}
const RECEIPT =
  '%7B%22items%22%3A%5B%7B%22name%22%3A%22%D0%9F%D1%80%D0%BE%D0%B3%D1%83%D0%BB%D0%BA%D0%B0%22%2C%22quantity%22%3A1%2C%22sum%22%3A11%2C%22payment_method%22%3A%22full_payment%22%2C%22payment_object%22%3A%22service%22%2C%22tax%22%3A%22none%22%7D%5D%7D'

const START = {
  // demo:11.00:10:pass1
  plain: { md5: '1150cb3fae04dec27457259200c9d0da', sha256: '6937389309f25390ac61d47b518a6ae7e420c686412ff872a2e7419ded1a9561' },
  // demo:11.00:10:pass1:Shp_a=1:Shp_orderId=abc
  shp: { md5: '45cf4a8ac9ceb767ac21d3275c314ba0', sha256: '8f68944d78a8165df612073c723853020962aa9ba92b4f6e5e820d14cce0ef5f' },
  // demo:11.00:10:<RECEIPT>:pass1:Shp_orderId=abc
  receipt: { md5: '77a508e03213d584d73ebed307b5901b', sha256: 'fefc9d598b9dba84e38f3f3604d99702a994f6224b4b98bacc9f9c033971836f' },
}

// 100.000000:450009:pass2:Shp_login=Vasya:Shp_oplata=1
const RESULT_MD5 = '3cc22bfd8d2eaf5fdda3469dc4f81a23'
const RESULT_SHA256 = '7ea10908c8386fcd3b55dc0de7ae1a6295df9beff66dd014685b817ee07df760'

// demo:1932809606:pass2
const OPSTATE = { md5: 'cda47ca7bab6b3ba0c65f2457d10408d', sha256: 'b3e0709aa04ea4d0540a2704d6ae9000380103070941137b030f8e09d83bb938' }

describe('signStartPayment (SC3)', () => {
  it.each(['md5', 'sha256'] as const)('%s: signs login:outSum:invId:password1 without Receipt or Shp', async (algorithm) => {
    const { signStartPayment } = await loadSignature(algorithm)
    expect(signStartPayment({ login: 'demo', outSum: '11.00', invId: '10', password1: 'pass1' })).toBe(START.plain[algorithm])
  })

  it.each(['md5', 'sha256'] as const)('%s: appends Shp params after the password, sorted by key', async (algorithm) => {
    const { signStartPayment } = await loadSignature(algorithm)
    const signature = signStartPayment({
      login: 'demo',
      outSum: '11.00',
      invId: '10',
      password1: 'pass1',
      shp: { Shp_orderId: 'abc', Shp_a: '1' },
    })
    expect(signature).toBe(START.shp[algorithm])
  })

  it.each(['md5', 'sha256'] as const)('%s: puts the Receipt between InvId and the password', async (algorithm) => {
    const { signStartPayment } = await loadSignature(algorithm)
    const signature = signStartPayment({
      login: 'demo',
      outSum: '11.00',
      invId: '10',
      receipt: RECEIPT,
      password1: 'pass1',
      shp: { Shp_orderId: 'abc' },
    })
    expect(signature).toBe(START.receipt[algorithm])
  })
})

describe('verifyResultSignature (SC4)', () => {
  const params = (signature: string, overrides: Record<string, string> = {}) => ({
    OutSum: '100.000000',
    InvId: '450009',
    SignatureValue: signature,
    Shp_login: 'Vasya',
    Shp_oplata: '1',
    ...overrides,
  })

  it('accepts the correct signature in lower case', async () => {
    const { verifyResultSignature } = await loadSignature('md5')
    expect(verifyResultSignature(params(RESULT_MD5), 'pass2')).toBe(true)
  })

  it('accepts the correct signature in upper case', async () => {
    const { verifyResultSignature } = await loadSignature('md5')
    expect(verifyResultSignature(params(RESULT_MD5.toUpperCase()), 'pass2')).toBe(true)
  })

  it('uses the configured algorithm (sha256)', async () => {
    const { verifyResultSignature } = await loadSignature('sha256')
    expect(verifyResultSignature(params(RESULT_SHA256), 'pass2')).toBe(true)
    expect(verifyResultSignature(params(RESULT_MD5), 'pass2')).toBe(false)
  })

  it('rejects a wrong signature', async () => {
    const { verifyResultSignature } = await loadSignature('md5')
    expect(verifyResultSignature(params('0'.repeat(32)), 'pass2')).toBe(false)
  })

  it('rejects a signature made with password #1', async () => {
    const { verifyResultSignature } = await loadSignature('md5')
    expect(verifyResultSignature(params(RESULT_MD5), 'pass1')).toBe(false)
  })

  it('hashes OutSum exactly as received: 100.00 differs from 100.000000', async () => {
    const { verifyResultSignature } = await loadSignature('md5')
    expect(verifyResultSignature(params(RESULT_MD5, { OutSum: '100.00' }), 'pass2')).toBe(false)
  })

  it('rejects when a signed Shp param is missing from the request', async () => {
    const { verifyResultSignature } = await loadSignature('md5')
    const { Shp_oplata: _dropped, ...withoutOne } = params(RESULT_MD5)
    expect(verifyResultSignature(withoutOne, 'pass2')).toBe(false)
  })

  it('rejects when an extra Shp param is added to the request', async () => {
    const { verifyResultSignature } = await loadSignature('md5')
    expect(verifyResultSignature(params(RESULT_MD5, { Shp_extra: 'x' }), 'pass2')).toBe(false)
  })

  it.each(['', 'abc', RESULT_MD5.slice(0, 31), `${RESULT_MD5}00`, 'zz'.repeat(16)])(
    'returns false without throwing for signature %j',
    async (signature) => {
      const { verifyResultSignature } = await loadSignature('md5')
      expect(() => verifyResultSignature(params(signature), 'pass2')).not.toThrow()
      expect(verifyResultSignature(params(signature), 'pass2')).toBe(false)
    },
  )

  it('returns false when SignatureValue is absent', async () => {
    const { verifyResultSignature } = await loadSignature('md5')
    const { SignatureValue: _dropped, ...unsigned } = params(RESULT_MD5)
    expect(verifyResultSignature(unsigned, 'pass2')).toBe(false)
  })
})

describe('signResultParams', () => {
  it('produces the signature verifyResultSignature accepts', async () => {
    const { signResultParams } = await loadSignature('md5')
    const signature = signResultParams({
      outSum: '100.000000',
      invId: '450009',
      password2: 'pass2',
      shp: { Shp_oplata: '1', Shp_login: 'Vasya' },
    })
    expect(signature).toBe(RESULT_MD5)
  })
})

describe('signOpState (SC33)', () => {
  it.each(['md5', 'sha256'] as const)('%s: signs login:invoiceId:password2', async (algorithm) => {
    const { signOpState } = await loadSignature(algorithm)
    expect(signOpState('demo', '1932809606', 'pass2')).toBe(OPSTATE[algorithm])
  })
})
