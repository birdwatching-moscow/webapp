import { describe, it, expect } from 'vitest'
import { alertRecipientsSchema, MAX_ALERT_RECIPIENTS } from '@/lib/alerts/recipientsSchema'

const parse = (input: string) => alertRecipientsSchema.safeParse(input)
const firstError = (input: string) => {
  const r = parse(input)
  expect(r.success).toBe(false)
  return r.success ? '' : r.error.issues[0].message
}

describe('alertRecipientsSchema', () => {
  it('SC11: trims, lower-cases, deduplicates and splits on newline, comma and semicolon', () => {
    const r = parse(' A@X.ru \nb@x.ru,\nA@x.ru; c@x.ru')
    expect(r.success && r.data).toEqual(['a@x.ru', 'b@x.ru', 'c@x.ru'])
  })

  it('SC12: empty or whitespace-only input → «Нужен хотя бы один адрес»', () => {
    expect(firstError('')).toBe('Нужен хотя бы один адрес')
    expect(firstError(' \n , ; ')).toBe('Нужен хотя бы один адрес')
  })

  it('SC13: more than 10 distinct addresses → «Не больше 10 адресов»; exactly 10 passes', () => {
    const addresses = (n: number) => Array.from({ length: n }, (_, i) => `u${i}@x.ru`).join('\n')
    expect(MAX_ALERT_RECIPIENTS).toBe(10)
    expect(parse(addresses(10)).success).toBe(true)
    expect(firstError(addresses(11))).toBe('Не больше 10 адресов')
  })

  it('SC13: duplicates do not count towards the limit', () => {
    const tenPlusDuplicate = Array.from({ length: 10 }, (_, i) => `u${i}@x.ru`).concat('U0@x.ru').join('\n')
    expect(parse(tenPlusDuplicate).success).toBe(true)
  })

  it('SC14: an invalid address names it', () => {
    expect(firstError('a@x.ru\nnot-an-email')).toBe('Некорректный адрес: not-an-email')
  })

  it('SC14: an address longer than 254 characters is rejected', () => {
    const long = `${'a'.repeat(250)}@x.ru`
    expect(firstError(long)).toMatch(/^Некорректный адрес: /)
  })
})
