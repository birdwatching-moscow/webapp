import { formatOutSum6 } from '@/lib/payments/money'
import { signResultParams } from './signature'

// Fixed credentials for ROBOKASSA_MODE=stub (local dev, CI, staging until the account exists).
// Not secret: in stub mode nothing reaches Robokassa, and production refuses stub mode (lib/env.ts).
export const ROBOKASSA_STUB_MERCHANT_LOGIN = 'stub-merchant'
export const ROBOKASSA_STUB_PASSWORD1 = 'stub-password-1'
export const ROBOKASSA_STUB_PASSWORD2 = 'stub-password-2'

/** ResultURL parameters as Robokassa would send them for a live payment, signed with the stub password #2. */
export function buildStubCallback(input: { invId: bigint; orderId: string; amountKopecks: number }): Record<string, string> {
  const outSum = formatOutSum6(input.amountKopecks)
  const invId = input.invId.toString()
  const shp = { Shp_orderId: input.orderId }
  return {
    OutSum: outSum,
    InvId: invId,
    ...shp,
    SignatureValue: signResultParams({ outSum, invId, password2: ROBOKASSA_STUB_PASSWORD2, shp }),
  }
}
