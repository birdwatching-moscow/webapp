const KOPECKS_PER_RUBLE = 100

/**
 * Converts an integer kopecks amount into the two-decimal RUB string ЮKassa expects
 * (e.g. `150000` -> `"1500.00"`). Uses integer arithmetic only — never
 * `Number.toFixed` on the result of a floating-point division — so there is no
 * float drift anywhere in the money path.
 */
export function kopecksToString(kopecks: number): string {
  const rubles = Math.trunc(kopecks / KOPECKS_PER_RUBLE)
  const remainder = Math.abs(kopecks % KOPECKS_PER_RUBLE)
  const decimals = remainder.toString().padStart(2, '0')
  return `${rubles}.${decimals}`
}

const DIGITS_ONLY = /^\d+$/
const MAX_FRACTION_DIGITS = 2

/**
 * Parses ЮKassa's RUB string (`"1500.00"`, `"99.9"`) into integer kopecks without float math.
 * Returns undefined for anything that is not a plain non-negative amount.
 */
export function rublesStringToKopecks(value: string): number | undefined {
  const [rubles, fraction = '', ...rest] = value.trim().split('.')
  if (rest.length > 0 || !DIGITS_ONLY.test(rubles)) return undefined
  if (fraction.length > MAX_FRACTION_DIGITS || (fraction !== '' && !DIGITS_ONLY.test(fraction))) return undefined
  return Number(rubles) * KOPECKS_PER_RUBLE + Number(fraction.padEnd(MAX_FRACTION_DIGITS, '0'))
}
