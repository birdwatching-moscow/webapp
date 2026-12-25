import { NextResponse } from 'next/server'
import { HTTP_STATUS_BAD_GATEWAY, HTTP_STATUS_NOT_FOUND } from '@/lib/constants'
import { env } from '@/lib/env'
import { validateRequest } from '@/lib/api/validate'
import { parseOutSum } from '@/lib/payments/money'
import { buildStubCallback } from '@/lib/payments/robokassa/stub'
import { devStubPaySchema } from '@/lib/validation/payment'
import { API_ROUTES } from '@/utils/routes'
import { POST as handleResult } from '@/app/api/payments/robokassa/result/route'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Dev stub «Оплатить» (ROBOKASSA_MODE=stub only): builds the callback Robokassa would send for a live
 * payment, signed with the stub password #2, and runs the real ResultURL handler in-process — so the
 * signature, amount and order checks are exercised, without a request through nginx basic auth.
 * Needs ROBOKASSA_VERIFY_IP=false: an in-process request has no Robokassa source IP.
 */
export async function POST(req: Request): Promise<NextResponse> {
  if (env.ROBOKASSA_MODE !== 'stub') return NextResponse.json({ error: 'Not found' }, { status: HTTP_STATUS_NOT_FOUND })

  const parsed = await validateRequest(req, devStubPaySchema)
  if (!parsed.success) return parsed.response
  const { invId, orderId, amount } = parsed.data

  const callback = buildStubCallback({ invId: BigInt(invId), orderId, amountKopecks: parseOutSum(amount) ?? 0 })
  const result = await handleResult(
    new Request(new URL(API_ROUTES.payments.robokassaResult, req.url), {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(callback).toString(),
    }),
  )

  const accepted = (await result.text()).startsWith('OK')
  return accepted
    ? NextResponse.json({ ok: true })
    : NextResponse.json({ ok: false, status: result.status }, { status: HTTP_STATUS_BAD_GATEWAY })
}
