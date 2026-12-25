import { NextResponse } from 'next/server'
import { HTTP_STATUS_CONFLICT, HTTP_STATUS_NOT_FOUND } from '@/lib/constants'
import { env } from '@/lib/env'
import { validateRequest } from '@/lib/api/validate'
import { applyPaymentResult } from '@/lib/payments/applyPaymentResult'
import { devStubCancelSchema } from '@/lib/validation/payment'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Dev stub «Отменить» (ROBOKASSA_MODE=stub only). Robokassa sends no cancel notification: in live mode
 * an abandoned invoice is failed by the reconciliation job. This applies that same outcome at once.
 */
export async function POST(req: Request): Promise<NextResponse> {
  if (env.ROBOKASSA_MODE !== 'stub') return NextResponse.json({ error: 'Not found' }, { status: HTTP_STATUS_NOT_FOUND })

  const parsed = await validateRequest(req, devStubCancelSchema)
  if (!parsed.success) return parsed.response
  const { invId, orderId } = parsed.data

  const outcome = await applyPaymentResult({ invId: BigInt(invId), status: 'canceled', amountKopecks: 0, orderId })
  return outcome === 'order-mismatch'
    ? NextResponse.json({ ok: false }, { status: HTTP_STATUS_CONFLICT })
    : NextResponse.json({ ok: true })
}
