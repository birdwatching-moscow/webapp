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

// Robokassa sends OutSum with 6 decimals in live mode ("100.000000") and 2 in test mode ("100.00").
const OUT_SUM_DECIMALS = 6
const ZEROS_ONLY = /^0*$/

/**
 * Parses a Robokassa `OutSum` into integer kopecks without float math. Returns undefined for
 * anything else, including a value with a non-zero digit past the kopecks (never rounded).
 */
export function parseOutSum(value: string): number | undefined {
  const [rubles, fraction, ...rest] = value.split('.')
  if (rest.length > 0 || !DIGITS_ONLY.test(rubles)) return undefined
  if (fraction !== undefined && (fraction.length > OUT_SUM_DECIMALS || !DIGITS_ONLY.test(fraction))) return undefined
  const digits = fraction ?? ''
  if (!ZEROS_ONLY.test(digits.slice(MAX_FRACTION_DIGITS))) return undefined
  return Number(rubles) * KOPECKS_PER_RUBLE + Number(digits.slice(0, MAX_FRACTION_DIGITS).padEnd(MAX_FRACTION_DIGITS, '0'))
}

/** Kopecks as a live-format Robokassa OutSum (`10000` -> `"100.000000"`); used by the stub. */
export function formatOutSum6(kopecks: number): string {
  return `${kopecksToString(kopecks)}${'0'.repeat(OUT_SUM_DECIMALS - MAX_FRACTION_DIGITS)}`
}
