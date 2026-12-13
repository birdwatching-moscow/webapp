import { describe, it, expect } from 'vitest'
import { describePaymentIssue, paymentIssueParts } from '@/lib/admin/paymentIssueText'
import { formatKopecksShort } from '@/utils/formatMoney'

// Admins don't read English: the stored issue text (written by applyPaymentResult, read by alerts) stays as is,
// and is shown to people in Russian.

const WALKS = [
  { id: 'walk-1', title: 'Утки на пруду' },
  { id: 'walk-2', title: 'Совы' },
]

const OVERSOLD_RU = 'Мест продано больше, чем есть: на прогулке «Утки на пруду» оплаченных билетов — 11, а мест — 10.'

describe('describePaymentIssue', () => {
  it('oversold → Russian, with the walk name instead of its id', () => {
    expect(describePaymentIssue('Oversold: walk walk-1 has 11 paid tickets for capacity 10', WALKS)).toBe(OVERSOLD_RU)
  })

  it('several oversold walks (joined with «; ») → one sentence each', () => {
    const text = 'Oversold: walk walk-1 has 11 paid tickets for capacity 10; Oversold: walk walk-2 has 7 paid tickets for capacity 6'
    expect(describePaymentIssue(text, WALKS)).toBe(
      `${OVERSOLD_RU} Мест продано больше, чем есть: на прогулке «Совы» оплаченных билетов — 7, а мест — 6.`,
    )
  })

  it('a walk that is no longer known → says so instead of showing the id', () => {
    expect(describePaymentIssue('Oversold: walk gone-id has 3 paid tickets for capacity 2', WALKS)).toBe(
      'Мест продано больше, чем есть: на прогулке (не найдена) оплаченных билетов — 3, а мест — 2.',
    )
  })

  it('amount mismatch → Russian, in rubles', () => {
    expect(describePaymentIssue('Amount mismatch: expected 150000 kopecks, received 100 kopecks', WALKS)).toBe(
      `Сумма оплаты не совпала с суммой заказа: ожидалось ${formatKopecksShort(150000)}, пришло ${formatKopecksShort(100)}.`,
    )
  })

  // Changed with human OK: an unknown (English) text was shown as is; admins don't read English.
  it('an unknown text is explained in Russian, the raw text kept for the developers', () => {
    expect(describePaymentIssue('amount mismatch', WALKS)).toBe(
      'Проблема с оплатой, которую сайт не смог расшифровать. Передайте разработчикам текст: «amount mismatch».',
    )
  })

  it('a known format with extra text after it is not recognised either (no guessing)', () => {
    expect(describePaymentIssue('Oversold: walk walk-1 has 13 paid tickets for capacity 12 (demo)', WALKS))
      .toMatch(/^Проблема с оплатой, которую сайт не смог расшифровать/)
  })
})

describe('paymentIssueParts (for links on the order page)', () => {
  it('an oversold part carries its walk, other parts do not', () => {
    const parts = paymentIssueParts(
      'Oversold: walk walk-1 has 11 paid tickets for capacity 10; Amount mismatch: expected 100 kopecks, received 50 kopecks',
      WALKS,
    )
    expect(parts).toHaveLength(2)
    expect(parts[0].walk).toEqual({ id: 'walk-1', title: 'Утки на пруду' })
    expect(parts[1].walk).toBeUndefined()
  })

  it('an oversold part for an unknown walk has no walk to link to', () => {
    expect(paymentIssueParts('Oversold: walk gone-id has 3 paid tickets for capacity 2', WALKS)[0].walk).toBeUndefined()
  })
})
