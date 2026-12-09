import { NextResponse } from 'next/server'
import { createAppLogger } from '@/lib/appLogger'
import { HTTP_STATUS_BAD_REQUEST, HTTP_STATUS_FORBIDDEN, HTTP_STATUS_INTERNAL_SERVER_ERROR } from '@/lib/constants'
import { applyPaymentResult } from '@/lib/payments/applyPaymentResult'
import { yookassaNotificationSchema } from '@/lib/validation/payment'

const log = createAppLogger('yookassa:webhook')

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const KOPECKS_PER_RUBLE = 100

// NOTE: dynamic import (not a static top-level import) so module resolution is
// deferred until the handler actually runs — required for the mocked
// '@/lib/payments/yookassa/allowlist' module to resolve correctly in tests.
async function getIpAllowlist(): Promise<string[]> {
  return (await import('@/lib/payments/yookassa/allowlist')).YOOKASSA_IP_ALLOWLIST
}

function getClientIp(req: Request): string | null {
  return req.headers.get('X-Real-IP') ?? req.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ?? null
}

function toKopecks(value: string): number {
  return Math.round(parseFloat(value) * KOPECKS_PER_RUBLE)
}

export async function POST(req: Request): Promise<NextResponse> {
  const verifyIp = process.env.YOOKASSA_VERIFY_IP !== 'false'
  if (verifyIp) {
    const allowlist = await getIpAllowlist()
    const clientIp = getClientIp(req)
    if (!clientIp || !allowlist.includes(clientIp)) {
      // Warning: scanners hit this too. A burst from real ЮKassa IPs means the allowlist is stale.
      log.warn('webhook from non-allowlisted IP', { ip: clientIp })
      return NextResponse.json({ error: 'Forbidden' }, { status: HTTP_STATUS_FORBIDDEN })
    }
  }

  const body = await req.json().catch(() => null)
  const parsed = yookassaNotificationSchema.safeParse(body)
  if (!parsed.success) {
    // Past the IP check this is (almost certainly) ЮKassa — an unparsed notification is a lost payment update.
    log.error('webhook notification failed validation', {
      issues: parsed.error?.issues.map(i => `${i.path.join('.')}: ${i.message}`) ?? ['body is not JSON'],
    })
    return NextResponse.json({ error: 'Validation failed' }, { status: HTTP_STATUS_BAD_REQUEST })
  }

  const { event, object } = parsed.data

  if (event === 'payment.succeeded' || event === 'payment.canceled') {
    try {
      await applyPaymentResult({
        paymentId: object.id,
        status: event === 'payment.succeeded' ? 'succeeded' : 'canceled',
        amountKopecks: toKopecks(object.amount.value),
        orderId: object.metadata?.orderId,
      })
    } catch (err) {
      // 500 makes ЮKassa retry the notification. Payment id in the message: one alert email per payment.
      log.error(`webhook processing failed for payment ${object.id}`, { paymentId: object.id, event, err })
      return NextResponse.json({ error: 'Internal error' }, { status: HTTP_STATUS_INTERNAL_SERVER_ERROR })
    }
    return NextResponse.json({ ok: true })
  }

  if (event === 'payment.waiting_for_capture') {
    log.warn('unexpected waiting_for_capture', { paymentId: object.id })
    return NextResponse.json({ ok: true })
  }

  if (event === 'refund.succeeded') {
    log.info('refund.succeeded', { id: object.id })
    return NextResponse.json({ ok: true })
  }

  // Anything else: log and acknowledge so ЮKassa stops retrying.
  log.info('unhandled event', { event, id: object.id })
  return NextResponse.json({ ok: true })
}
