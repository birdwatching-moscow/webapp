// @vitest-environment node
import { describe, it, expect, afterEach, vi } from 'vitest'
import { ROBOKASSA_DESCRIPTION_MAX_LENGTH, ROBOKASSA_RECEIPT_NAME_MAX_LENGTH } from '@/lib/constants'

// Spec: dev/specs/robokassa-payment/spec.md — SC6 (receipt), SC7 (description).

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

async function loadReceipt(tax?: string) {
  vi.stubEnv('APP_ENV', undefined)
  vi.stubEnv('ROBOKASSA_RECEIPT_TAX', tax)
  return import('@/lib/payments/robokassa/receipt')
}

const decode = (receipt: string) => JSON.parse(decodeURIComponent(receipt)) as {
  sno?: unknown
  items: Record<string, unknown>[]
}

describe('buildRobokassaReceipt (SC6)', () => {
  it('builds one item per line with the line total in rubles and the fixed method/object', async () => {
    const { buildRobokassaReceipt } = await loadReceipt()
    const receipt = buildRobokassaReceipt({
      totalKopecks: 150001,
      items: [
        { name: 'Прогулка – Взрослый', quantity: 2, unitPriceKopecks: 75000 },
        { name: 'Бинокль', quantity: 1, unitPriceKopecks: 1 },
      ],
    })
    expect(decode(receipt)).toEqual({
      items: [
        { name: 'Прогулка – Взрослый', quantity: 2, sum: 1500, payment_method: 'full_payment', payment_object: 'service', tax: 'none' },
        { name: 'Бинокль', quantity: 1, sum: 0.01, payment_method: 'full_payment', payment_object: 'service', tax: 'none' },
      ],
    })
  })

  it('sends no sno', async () => {
    const { buildRobokassaReceipt } = await loadReceipt()
    const receipt = buildRobokassaReceipt({ totalKopecks: 100, items: [{ name: 'A', quantity: 1, unitPriceKopecks: 100 }] })
    expect(decode(receipt)).not.toHaveProperty('sno')
  })

  it('takes tax from ROBOKASSA_RECEIPT_TAX', async () => {
    const { buildRobokassaReceipt } = await loadReceipt('vat20')
    const receipt = buildRobokassaReceipt({ totalKopecks: 100, items: [{ name: 'A', quantity: 1, unitPriceKopecks: 100 }] })
    expect(decode(receipt).items[0].tax).toBe('vat20')
  })

  it('keeps kopecks exact in sum (no float drift)', async () => {
    const { buildRobokassaReceipt } = await loadReceipt()
    const receipt = buildRobokassaReceipt({ totalKopecks: 3 * 3333, items: [{ name: 'A', quantity: 3, unitPriceKopecks: 3333 }] })
    expect(decode(receipt).items[0].sum).toBe(99.99)
  })

  it(`truncates name to ${ROBOKASSA_RECEIPT_NAME_MAX_LENGTH} characters`, async () => {
    const { buildRobokassaReceipt } = await loadReceipt()
    const receipt = buildRobokassaReceipt({
      totalKopecks: 100,
      items: [{ name: 'Я'.repeat(ROBOKASSA_RECEIPT_NAME_MAX_LENGTH + 20), quantity: 1, unitPriceKopecks: 100 }],
    })
    expect(decode(receipt).items[0].name).toBe('Я'.repeat(ROBOKASSA_RECEIPT_NAME_MAX_LENGTH))
  })

  it('throws when the lines do not sum to the charged total', async () => {
    const { buildRobokassaReceipt } = await loadReceipt()
    expect(() =>
      buildRobokassaReceipt({ totalKopecks: 101, items: [{ name: 'A', quantity: 1, unitPriceKopecks: 100 }] }),
    ).toThrow(/do not sum/)
  })

  it('returns URL-encoded compact JSON', async () => {
    const { buildRobokassaReceipt } = await loadReceipt()
    const receipt = buildRobokassaReceipt({ totalKopecks: 100, items: [{ name: 'Прогулка', quantity: 1, unitPriceKopecks: 100 }] })
    expect(receipt).toBe(encodeURIComponent(JSON.stringify(decode(receipt))))
    expect(receipt).not.toMatch(/[{}":,\s]/)
    expect(decodeURIComponent(receipt)).not.toMatch(/\s(?=")|":\s/)
  })
})

describe('buildRobokassaDescription (SC7)', () => {
  const ORDER_ID = '0f8b3c2e-1d4a-4f7e-9a6b-123456789abc'

  it('starts with the short order id and lists unique titles', async () => {
    const { buildRobokassaDescription } = await import('@/lib/payments/robokassa/description')
    expect(buildRobokassaDescription(ORDER_ID, ['Утро в Царицыно', 'Утро в Царицыно', 'Кузьминки'])).toBe(
      'Заказ 0f8b3c2e Утро в Царицыно, Кузьминки',
    )
  })

  it('replaces special characters with spaces and collapses whitespace', async () => {
    const { buildRobokassaDescription } = await import('@/lib/payments/robokassa/description')
    const description = buildRobokassaDescription(ORDER_ID, ['«Совы» & <ночь> "#1"'])
    expect(description).not.toMatch(/[«»"&<>#]/)
    expect(description).not.toMatch(/\s{2,}/)
    expect(description).toBe('Заказ 0f8b3c2e Совы ночь 1')
  })

  it(`is at most ${ROBOKASSA_DESCRIPTION_MAX_LENGTH} characters`, async () => {
    const { buildRobokassaDescription } = await import('@/lib/payments/robokassa/description')
    const description = buildRobokassaDescription(ORDER_ID, ['Очень длинное название прогулки '.repeat(10)])
    expect(description.length).toBeLessThanOrEqual(ROBOKASSA_DESCRIPTION_MAX_LENGTH)
    expect(description.startsWith('Заказ 0f8b3c2e ')).toBe(true)
  })

  it('is never empty for a normal order, even when titles are only special characters', async () => {
    const { buildRobokassaDescription } = await import('@/lib/payments/robokassa/description')
    expect(buildRobokassaDescription(ORDER_ID, ['«»'])).toBe('Заказ 0f8b3c2e')
  })
})
