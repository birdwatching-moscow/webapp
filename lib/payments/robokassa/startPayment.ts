import { env } from '@/lib/env'
import { toMoscowDatetimeLocal } from '@/lib/moscowTime'
import { kopecksToString } from '@/lib/payments/money'
import type { StartPaymentParams } from '@/types/robokassa'
import { getRobokassaCredentials } from './credentials'
import { buildRobokassaDescription } from './description'
import { buildRobokassaReceipt } from './receipt'
import { signStartPayment } from './signature'

export interface StartPaymentInput {
  order: { id: string; paymentInvId: bigint; totalKopecks: number; expiresAt: Date }
  lineItems: readonly { title: string; quantity: number; unitPriceKopecks: number }[]
  /** The buyer's account email; the receipt goes there. Empty: Robokassa asks the buyer. */
  buyerEmail: string
}

/**
 * The signed parameters for `Robokassa.StartPayment`. Built locally: no request to Robokassa.
 * The `Receipt` value in the params and in the signature is the same string.
 */
export function buildStartPayment({ order, lineItems, buyerEmail }: StartPaymentInput): StartPaymentParams {
  const { login, password1 } = getRobokassaCredentials()
  const outSum = kopecksToString(order.totalKopecks)
  const invId = order.paymentInvId.toString()
  const shp = { Shp_orderId: order.id }
  const receipt = env.ROBOKASSA_RECEIPT_ENABLED
    ? buildRobokassaReceipt({
        totalKopecks: order.totalKopecks,
        items: lineItems.map((item) => ({ name: item.title, quantity: item.quantity, unitPriceKopecks: item.unitPriceKopecks })),
      })
    : undefined

  return {
    MerchantLogin: login,
    OutSum: outSum,
    InvId: invId,
    Description: buildRobokassaDescription(order.id, lineItems.map((item) => item.title)),
    Culture: 'ru',
    Encoding: 'utf-8',
    ...(env.ROBOKASSA_MODE === 'test' && { IsTest: '1' as const }),
    ...(receipt !== undefined && { Receipt: receipt }),
    ...(buyerEmail && { Email: buyerEmail }),
    ExpirationDate: toMoscowDatetimeLocal(order.expiresAt),
    ...shp,
    SignatureValue: signStartPayment({ login, outSum, invId, receipt, password1, shp }),
  }
}
