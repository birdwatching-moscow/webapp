import { describe, it, expect, afterEach, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

async function loadEnvModule() {
  return import('@/lib/env')
}

describe('lib/env — booleanFlag transform', () => {
  it('YOOKASSA_VERIFY_IP=true parses to true', async () => {
    vi.stubEnv('YOOKASSA_VERIFY_IP', 'true')
    const { env } = await loadEnvModule()
    expect(env.YOOKASSA_VERIFY_IP).toBe(true)
  })

  it('YOOKASSA_VERIFY_IP=false parses to false', async () => {
    vi.stubEnv('YOOKASSA_VERIFY_IP', 'false')
    const { env } = await loadEnvModule()
    expect(env.YOOKASSA_VERIFY_IP).toBe(false)
  })

  it('YOOKASSA_VERIFY_IP absent uses default (true)', async () => {
    const { env } = await loadEnvModule()
    expect(env.YOOKASSA_VERIFY_IP).toBe(true)
  })

  it('YOOKASSA_RECEIPT_ENABLED=false parses to false', async () => {
    vi.stubEnv('YOOKASSA_RECEIPT_ENABLED', 'false')
    const { env } = await loadEnvModule()
    expect(env.YOOKASSA_RECEIPT_ENABLED).toBe(false)
  })
})

describe('lib/env — defaults', () => {
  it('YOOKASSA_MODE defaults to "stub"', async () => {
    const { env } = await loadEnvModule()
    expect(env.YOOKASSA_MODE).toBe('stub')
  })

  it('APP_URL defaults to http://localhost:3000', async () => {
    const { env } = await loadEnvModule()
    expect(env.APP_URL).toBe('http://localhost:3000')
  })
})

describe('lib/env — live mode validation', () => {
  it('throws at startup when YOOKASSA_MODE=live and YOOKASSA_SHOP_ID is missing', async () => {
    vi.stubEnv('YOOKASSA_MODE', 'live')
    vi.stubEnv('YOOKASSA_SECRET_KEY', 'sk-test')
    vi.stubEnv('YOOKASSA_VAT_CODE', '1')
    await expect(loadEnvModule()).rejects.toThrow(/YOOKASSA_SHOP_ID/)
  })

  it('throws at startup when YOOKASSA_MODE=live and YOOKASSA_SECRET_KEY is missing', async () => {
    vi.stubEnv('YOOKASSA_MODE', 'live')
    vi.stubEnv('YOOKASSA_SHOP_ID', 'shop-123')
    vi.stubEnv('YOOKASSA_VAT_CODE', '1')
    await expect(loadEnvModule()).rejects.toThrow(/YOOKASSA_SECRET_KEY/)
  })

  it('throws at startup when YOOKASSA_MODE=live, receipts enabled, and YOOKASSA_VAT_CODE is missing', async () => {
    vi.stubEnv('YOOKASSA_MODE', 'live')
    vi.stubEnv('YOOKASSA_SHOP_ID', 'shop-123')
    vi.stubEnv('YOOKASSA_SECRET_KEY', 'sk-test')
    vi.stubEnv('YOOKASSA_RECEIPT_ENABLED', 'true')
    await expect(loadEnvModule()).rejects.toThrow(/YOOKASSA_VAT_CODE/)
  })

  it('does not throw when YOOKASSA_MODE=live and receipts are disabled (no VAT code needed)', async () => {
    vi.stubEnv('YOOKASSA_MODE', 'live')
    vi.stubEnv('YOOKASSA_SHOP_ID', 'shop-123')
    vi.stubEnv('YOOKASSA_SECRET_KEY', 'sk-test')
    vi.stubEnv('YOOKASSA_RECEIPT_ENABLED', 'false')
    const { env } = await loadEnvModule()
    expect(env.YOOKASSA_MODE).toBe('live')
  })

  it('does not throw in stub mode with no credentials', async () => {
    vi.stubEnv('YOOKASSA_MODE', 'stub')
    const { env } = await loadEnvModule()
    expect(env.YOOKASSA_MODE).toBe('stub')
  })
})

// Spec: dev/specs/robokassa-payment/spec.md — SC1, SC2, SC2b.

const ROBOKASSA_VARS = [
  'ROBOKASSA_MODE',
  'ROBOKASSA_MERCHANT_LOGIN',
  'ROBOKASSA_PASSWORD1',
  'ROBOKASSA_PASSWORD2',
  'ROBOKASSA_HASH_ALGORITHM',
  'ROBOKASSA_VERIFY_IP',
  'ROBOKASSA_RECEIPT_ENABLED',
  'ROBOKASSA_RECEIPT_TAX',
  'APP_ENV',
] as const

/** Clears every Robokassa variable (and APP_ENV) so the developer's shell cannot leak into a test. */
function clearRobokassaEnv() {
  for (const name of ROBOKASSA_VARS) vi.stubEnv(name, undefined)
}

function stubRobokassaCredentials(mode: 'test' | 'live') {
  vi.stubEnv('ROBOKASSA_MODE', mode)
  vi.stubEnv('ROBOKASSA_MERCHANT_LOGIN', 'shop-login')
  vi.stubEnv('ROBOKASSA_PASSWORD1', 'password-one')
  vi.stubEnv('ROBOKASSA_PASSWORD2', 'password-two')
}

describe('lib/env — Robokassa defaults (SC1)', () => {
  it('defaults to stub mode, md5, IP check on, receipts on, tax none', async () => {
    clearRobokassaEnv()
    const { env } = await loadEnvModule()
    expect(env.ROBOKASSA_MODE).toBe('stub')
    expect(env.ROBOKASSA_HASH_ALGORITHM).toBe('md5')
    expect(env.ROBOKASSA_VERIFY_IP).toBe(true)
    expect(env.ROBOKASSA_RECEIPT_ENABLED).toBe(true)
    expect(env.ROBOKASSA_RECEIPT_TAX).toBe('none')
  })

  it('stub mode needs no login or passwords', async () => {
    clearRobokassaEnv()
    vi.stubEnv('ROBOKASSA_MODE', 'stub')
    const { env } = await loadEnvModule()
    expect(env.ROBOKASSA_MODE).toBe('stub')
    expect(env.ROBOKASSA_MERCHANT_LOGIN).toBeUndefined()
    expect(env.ROBOKASSA_PASSWORD1).toBeUndefined()
    expect(env.ROBOKASSA_PASSWORD2).toBeUndefined()
  })

  it('ROBOKASSA_VERIFY_IP=false and ROBOKASSA_RECEIPT_ENABLED=false parse to false', async () => {
    clearRobokassaEnv()
    vi.stubEnv('ROBOKASSA_VERIFY_IP', 'false')
    vi.stubEnv('ROBOKASSA_RECEIPT_ENABLED', 'false')
    const { env } = await loadEnvModule()
    expect(env.ROBOKASSA_VERIFY_IP).toBe(false)
    expect(env.ROBOKASSA_RECEIPT_ENABLED).toBe(false)
  })

  it.each(['md5', 'sha1', 'sha256', 'sha384', 'sha512'])('accepts hash algorithm %s', async (algorithm) => {
    clearRobokassaEnv()
    vi.stubEnv('ROBOKASSA_HASH_ALGORITHM', algorithm)
    const { env } = await loadEnvModule()
    expect(env.ROBOKASSA_HASH_ALGORITHM).toBe(algorithm)
  })

  it.each(['none', 'vat0', 'vat10', 'vat110', 'vat20', 'vat120'])('accepts receipt tax %s', async (tax) => {
    clearRobokassaEnv()
    vi.stubEnv('ROBOKASSA_RECEIPT_TAX', tax)
    const { env } = await loadEnvModule()
    expect(env.ROBOKASSA_RECEIPT_TAX).toBe(tax)
  })
})

describe('lib/env — Robokassa test/live validation (SC2)', () => {
  it.each(['test', 'live'] as const)('%s mode with login and both passwords loads', async (mode) => {
    clearRobokassaEnv()
    stubRobokassaCredentials(mode)
    const { env } = await loadEnvModule()
    expect(env.ROBOKASSA_MODE).toBe(mode)
  })

  it.each([
    ['test', 'ROBOKASSA_MERCHANT_LOGIN'],
    ['test', 'ROBOKASSA_PASSWORD1'],
    ['test', 'ROBOKASSA_PASSWORD2'],
    ['live', 'ROBOKASSA_MERCHANT_LOGIN'],
    ['live', 'ROBOKASSA_PASSWORD1'],
    ['live', 'ROBOKASSA_PASSWORD2'],
  ] as const)('%s mode without %s throws naming it', async (mode, missing) => {
    clearRobokassaEnv()
    stubRobokassaCredentials(mode)
    vi.stubEnv(missing, undefined)
    await expect(loadEnvModule()).rejects.toThrow(new RegExp(missing))
  })

  it.each(['ROBOKASSA_MERCHANT_LOGIN', 'ROBOKASSA_PASSWORD1', 'ROBOKASSA_PASSWORD2'])(
    'live mode with an empty %s throws naming it',
    async (name) => {
      clearRobokassaEnv()
      stubRobokassaCredentials('live')
      vi.stubEnv(name, '')
      await expect(loadEnvModule()).rejects.toThrow(new RegExp(name))
    },
  )

  it.each([
    ['ROBOKASSA_MODE', 'sandbox'],
    ['ROBOKASSA_MODE', 'yookassa'],
    ['ROBOKASSA_HASH_ALGORITHM', 'ripemd160'],
    ['ROBOKASSA_RECEIPT_TAX', 'vat99'],
    ['ROBOKASSA_RECEIPT_TAX', ''],
  ])('%s=%j throws', async (name, value) => {
    clearRobokassaEnv()
    vi.stubEnv(name, value)
    await expect(loadEnvModule()).rejects.toThrow(new RegExp(name))
  })

  it('an invalid tax is ignored when receipts are disabled', async () => {
    clearRobokassaEnv()
    vi.stubEnv('ROBOKASSA_RECEIPT_ENABLED', 'false')
    vi.stubEnv('ROBOKASSA_RECEIPT_TAX', 'vat99')
    const { env } = await loadEnvModule()
    expect(env.ROBOKASSA_RECEIPT_ENABLED).toBe(false)
  })
})

describe('lib/env — stub refused in production (SC2b)', () => {
  it('explicit stub mode with APP_ENV=production throws naming ROBOKASSA_MODE', async () => {
    clearRobokassaEnv()
    vi.stubEnv('APP_ENV', 'production')
    vi.stubEnv('ROBOKASSA_MODE', 'stub')
    await expect(loadEnvModule()).rejects.toThrow(/ROBOKASSA_MODE/)
  })

  it('default (stub) mode with APP_ENV=production throws naming ROBOKASSA_MODE', async () => {
    clearRobokassaEnv()
    vi.stubEnv('APP_ENV', 'production')
    await expect(loadEnvModule()).rejects.toThrow(/ROBOKASSA_MODE/)
  })

  it('stub mode with APP_ENV=staging loads', async () => {
    clearRobokassaEnv()
    vi.stubEnv('APP_ENV', 'staging')
    const { env } = await loadEnvModule()
    expect(env.ROBOKASSA_MODE).toBe('stub')
  })

  it('live mode with APP_ENV=production loads', async () => {
    clearRobokassaEnv()
    vi.stubEnv('APP_ENV', 'production')
    stubRobokassaCredentials('live')
    const { env } = await loadEnvModule()
    expect(env.ROBOKASSA_MODE).toBe('live')
  })
})
