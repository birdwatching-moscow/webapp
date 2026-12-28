import { env } from '@/lib/env'
import { ROBOKASSA_RECEIPT_NAME_MAX_LENGTH } from '@/lib/constants'
import { kopecksToString } from '@/lib/payments/money'

export interface RobokassaReceiptLine {
  name: string
  quantity: number
  unitPriceKopecks: number
}

// Every walk ticket is a fully paid service (owner decision, spec "Decisions").
const PAYMENT_METHOD = 'full_payment'
const PAYMENT_OBJECT = 'service'

/**
 * The 54-ФЗ `Receipt` parameter: URL-encoded compact JSON `{ items }`, no `sno` (the cabinet's value is
 * used). `sum` is the line total in rubles, built from integer kopecks. Throws when the lines do not
 * sum to the charged total rather than send a receipt Robokassa would reject.
 */
export function buildRobokassaReceipt(input: { totalKopecks: number; items: readonly RobokassaReceiptLine[] }): string {
  const lineKopecks = input.items.map((item) => item.quantity * item.unitPriceKopecks)
  const sumKopecks = lineKopecks.reduce((sum, kopecks) => sum + kopecks, 0)
  if (sumKopecks !== input.totalKopecks) {
    throw new Error(
      `Receipt lines (${kopecksToString(sumKopecks)}) do not sum to the charged total (${kopecksToString(input.totalKopecks)})`,
    )
  }

  const items = input.items.map((item, index) => ({
    name: item.name.slice(0, ROBOKASSA_RECEIPT_NAME_MAX_LENGTH),
    quantity: item.quantity,
    sum: Number(kopecksToString(lineKopecks[index])),
    payment_method: PAYMENT_METHOD,
    payment_object: PAYMENT_OBJECT,
    tax: env.ROBOKASSA_RECEIPT_TAX,
  }))
  return encodeURIComponent(JSON.stringify({ items }))
}
