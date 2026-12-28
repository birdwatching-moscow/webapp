import { ROBOKASSA_DESCRIPTION_MAX_LENGTH } from '@/lib/constants'

const SHORT_ORDER_ID_LENGTH = 8
// The payment form accepts letters, digits and plain punctuation only.
const DISALLOWED_CHARACTERS = /[^\p{L}\p{N} .,-]/gu
const WHITESPACE_RUN = /\s+/g

/** `Заказ <first 8 of order id> <unique titles>`, cleaned of special characters and cut to the form limit. */
export function buildRobokassaDescription(orderId: string, titles: readonly string[]): string {
  const text = `Заказ ${orderId.slice(0, SHORT_ORDER_ID_LENGTH)} ${[...new Set(titles)].join(', ')}`
  return text
    .replace(DISALLOWED_CHARACTERS, ' ')
    .replace(WHITESPACE_RUN, ' ')
    .trim()
    .slice(0, ROBOKASSA_DESCRIPTION_MAX_LENGTH)
    .trim()
}
