// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// Spec: dev/specs/robokassa-payment/spec.md — SC33 (OpStateExt request and XML extraction)
// plus the state mapping of section 3 (assumed codes, see "Manual verification").

const { httpGet, axiosCreate, warn } = vi.hoisted(() => {
  const get = vi.fn()
  return {
    httpGet: get,
    axiosCreate: vi.fn(() => ({ get })),
    warn: vi.fn(),
  }
})

vi.mock('axios', () => ({ default: { create: axiosCreate } }))
vi.mock('@/lib/appLogger', () => ({
  createAppLogger: () => ({ warn, error: vi.fn(), info: vi.fn(), debug: vi.fn() }),
}))

beforeEach(() => {
  httpGet.mockReset()
  warn.mockReset()
  vi.stubEnv('APP_ENV', undefined)
  vi.stubEnv('ROBOKASSA_MODE', 'live')
  vi.stubEnv('ROBOKASSA_MERCHANT_LOGIN', 'demo')
  vi.stubEnv('ROBOKASSA_PASSWORD1', 'pass1')
  vi.stubEnv('ROBOKASSA_PASSWORD2', 'pass2')
  vi.stubEnv('ROBOKASSA_HASH_ALGORITHM', 'md5')
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

const loadOpState = () => import('@/lib/payments/robokassa/opState')

const xml = ({ result = 0, state, outSum, opKey }: { result?: number; state?: number; outSum?: string; opKey?: string }) => `<?xml version="1.0" encoding="utf-8"?>
<OperationStateResponse xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns="http://merchant.roboxchange.com/WebService/">
  <Result>
    <Code>${result}</Code>
  </Result>
  ${state === undefined ? '' : `<State>
    <Code>${state}</Code>
    <RequestDate>2026-12-24T10:00:00.000+03:00</RequestDate>
    <StateDate>2026-12-24T10:01:00.000+03:00</StateDate>
  </State>`}
  <Info>
    <IncCurrLabel>BankCardPSR</IncCurrLabel>
    <IncSum>1500.000000</IncSum>
    <IncAccount>220011******1234</IncAccount>
    <PaymentMethod>
      <Code>777</Code>
      <Description>Банковская карта</Description>
    </PaymentMethod>
    <OutCurrLabel>BNR</OutCurrLabel>
    ${outSum === undefined ? '' : `<OutSum>${outSum}</OutSum>`}
    ${opKey === undefined ? '' : `<OpKey>${opKey}</OpKey>`}
  </Info>
</OperationStateResponse>`

describe('parseOpStateXml (SC33)', () => {
  it('reads Result.Code and State.Code, not the PaymentMethod Code', async () => {
    const { parseOpStateXml } = await loadOpState()
    expect(parseOpStateXml(xml({ result: 0, state: 100, outSum: '1500.000000', opKey: 'op-key-1' }))).toEqual({
      resultCode: 0,
      stateCode: 100,
      outSum: '1500.000000',
      opKey: 'op-key-1',
    })
  })

  it('leaves absent sections undefined', async () => {
    const { parseOpStateXml } = await loadOpState()
    expect(parseOpStateXml(xml({ result: 3 }))).toEqual({ resultCode: 3 })
  })

  it('throws on a body that is not an OpStateExt response', async () => {
    const { parseOpStateXml } = await loadOpState()
    expect(() => parseOpStateXml('<html>Service unavailable</html>')).toThrow()
  })
})

describe('getOpState request (SC33)', () => {
  it('GETs OpStateExt with MerchantLogin, InvoiceID and Signature = hash(login:invId:password2)', async () => {
    httpGet.mockResolvedValue({ status: 200, data: xml({ state: 100, outSum: '1500.000000', opKey: 'k' }) })
    const { getOpState } = await loadOpState()
    await getOpState(BigInt('1932809606'))
    expect(httpGet).toHaveBeenCalledWith(
      'https://auth.robokassa.ru/Merchant/WebService/Service.asmx/OpStateExt',
      expect.objectContaining({
        params: { MerchantLogin: 'demo', InvoiceID: '1932809606', Signature: 'cda47ca7bab6b3ba0c65f2457d10408d' },
      }),
    )
  })

  it('creates its HTTP client with a timeout and without throwing on HTTP status', async () => {
    await loadOpState()
    expect(axiosCreate).toHaveBeenCalledWith(expect.objectContaining({ timeout: expect.any(Number), validateStatus: expect.any(Function) }))
  })
})

describe('getOpState mapping', () => {
  it('state 100 is succeeded with OutSum and OpKey', async () => {
    httpGet.mockResolvedValue({ status: 200, data: xml({ state: 100, outSum: '1500.000000', opKey: 'op-key-1' }) })
    const { getOpState } = await loadOpState()
    await expect(getOpState(BigInt(7))).resolves.toEqual({ status: 'succeeded', stateCode: 100, outSum: '1500.000000', opKey: 'op-key-1' })
  })

  it('state 10 is canceled', async () => {
    httpGet.mockResolvedValue({ status: 200, data: xml({ state: 10 }) })
    const { getOpState } = await loadOpState()
    await expect(getOpState(BigInt(7))).resolves.toMatchObject({ status: 'canceled', stateCode: 10 })
  })

  it.each([5, 50, 80])('state %i is pending', async (state) => {
    httpGet.mockResolvedValue({ status: 200, data: xml({ state }) })
    const { getOpState } = await loadOpState()
    await expect(getOpState(BigInt(7))).resolves.toMatchObject({ status: 'pending', stateCode: state })
    expect(warn).not.toHaveBeenCalled()
  })

  it('an unknown state is pending and logs a warning', async () => {
    httpGet.mockResolvedValue({ status: 200, data: xml({ state: 42 }) })
    const { getOpState } = await loadOpState()
    await expect(getOpState(BigInt(7))).resolves.toMatchObject({ status: 'pending', stateCode: 42 })
    expect(warn).toHaveBeenCalledWith('robokassa unknown operation state', expect.objectContaining({ invId: '7', stateCode: 42 }))
  })

  it('Result.Code 3 is not-found', async () => {
    httpGet.mockResolvedValue({ status: 200, data: xml({ result: 3 }) })
    const { getOpState } = await loadOpState()
    await expect(getOpState(BigInt(7))).resolves.toEqual({ status: 'not-found' })
  })

  it.each([1, 2, 1000])('any other non-zero Result.Code (%i) throws', async (result) => {
    httpGet.mockResolvedValue({ status: 200, data: xml({ result }) })
    const { getOpState } = await loadOpState()
    await expect(getOpState(BigInt(7))).rejects.toThrow(new RegExp(String(result)))
  })

  it.each([429, 500, 503, 400])('HTTP %i throws with that status', async (status) => {
    httpGet.mockResolvedValue({ status, data: '' })
    const { getOpState } = await loadOpState()
    await expect(getOpState(BigInt(7))).rejects.toMatchObject({ status })
  })

  it('a network error propagates', async () => {
    httpGet.mockRejectedValue(new Error('ECONNRESET'))
    const { getOpState } = await loadOpState()
    await expect(getOpState(BigInt(7))).rejects.toThrow('ECONNRESET')
  })
})
