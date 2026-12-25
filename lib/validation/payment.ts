import { z } from 'zod'
import { parseOutSum } from '@/lib/payments/money'

const MAX_INV_ID = BigInt('9223372036854775807') // Robokassa: InvId is 1..2^63-1
// A positive integer without leading zeros: echoed back exactly as we sent it.
const INV_ID_PATTERN = /^[1-9]\d{0,18}$/

export const invIdSchema = z
  .string()
  .regex(INV_ID_PATTERN, 'InvId must be a positive integer')
  // zod runs refinements even after the regex failed: only convert a well-formed value
  .refine(value => !INV_ID_PATTERN.test(value) || BigInt(value) <= MAX_INV_ID, 'InvId is above 2^63-1')

/**
 * The parameters every ResultURL callback carries. The other ones (`Fee`, `EMail`, `PaymentMethod`,
 * `IncCurrLabel`, `Shp_*`) are read by the route as they are; `OutSum` is parsed after the signature check.
 */
export const robokassaResultSchema = z.object({
  OutSum: z.string().min(1),
  InvId: invIdSchema,
  SignatureValue: z.string().min(1),
})

const ORDER_ID_MAX_LENGTH = 100

/** Body of the dev stub «Оплатить» button (ROBOKASSA_MODE=stub only). `amount` is rubles, e.g. `1500.00`. */
export const devStubPaySchema = z.object({
  invId: invIdSchema,
  orderId: z.string().min(1).max(ORDER_ID_MAX_LENGTH),
  amount: z.string().refine(value => parseOutSum(value) !== undefined, 'amount must be rubles like 1500.00'),
})

/** Body of the dev stub «Отменить» button. */
export const devStubCancelSchema = z.object({
  invId: invIdSchema,
  orderId: z.string().min(1).max(ORDER_ID_MAX_LENGTH),
})
