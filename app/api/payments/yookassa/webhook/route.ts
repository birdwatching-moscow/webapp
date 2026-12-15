import { NextResponse } from 'next/server'
import { createAppLogger } from '@/lib/appLogger'
import {
  HTTP_STATUS_BAD_REQUEST,
  HTTP_STATUS_FORBIDDEN,
  HTTP_STATUS_INTERNAL_SERVER_ERROR,
  HTTP_STATUS_NOT_FOUND,
} from '@/lib/constants'
import { env } from '@/lib/env'
import { getClientIp } from '@/lib/clientIp'
import { isIpInRanges } from '@/lib/ipRanges'
import { applyPaymentResult } from '@/lib/payments/applyPaymentResult'
import type { ApplyPaymentResultInput } from '@/lib/payments/applyPaymentResult'
import { getPayment } from '@/lib/payments/yookassa'
import { yookassaNotificationSchema } from '@/lib/validation/payment'

const log = createAppLogger('yookassa:webhook')

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const KOPECKS_PER_RUBLE = 100

const PAYMENT_EVENT_STATUS = {
  'payment.succeeded': 'succeeded',
  'payment.canceled': 'canceled',
} as const

type PaymentEvent = keyof typeof PAYMENT_EVENT_STATUS

const isPaymentEvent = (event: string): event is PaymentEvent => event in PAYMENT_EVENT_STATUS

// NOTE: dynamic import (not a static top-level import) so module resolution is
// deferred until the handler actually runs — required for the mocked
// '@/lib/payments/yookassa/allowlist' module to resolve correctly in tests.
async function getIpAllowlist(): Promise<readonly string[]> {
  return (await import('@/lib/payments/yookassa/allowlist')).YOOKASSA_IP_ALLOWLIST
}

function toKopecks(value: string): number {
  return Math.round(parseFloat(value) * KOPECKS_PER_RUBLE)
}

const isNotFound = (err: unknown): boolean =>
  typeof err === 'object' && err !== null && 'status' in err && err.status === HTTP_STATUS_NOT_FOUND

/** Thrown to answer the notification without settling anything. */
class WebhookReply extends Error {
  constructor(public readonly status: number) {
    super(`webhook reply ${status}`)
  }
}

type Notification = { event: PaymentEvent; paymentId: string; amountValue: string; orderId?: string }

/**
 * What to settle for a payment notification, or null to settle nothing.
 *
 * Live: ЮKassa does not sign notifications, so the body is only a hint — the payment is
 * re-read from the API and its status, amount and order id are used instead.
 * Stub (local dev, staging): the stub API always answers `pending`, so the body from the
 * dev confirmation page is trusted as before.
 */
async function resolvePayment(n: Notification): Promise<ApplyPaymentResultInput | null> {
  if (env.YOOKASSA_MODE !== 'live') {
    return {
      paymentId: n.paymentId,
      status: PAYMENT_EVENT_STATUS[n.event],
      amountKopecks: toKopecks(n.amountValue),
      orderId: n.orderId,
    }
  }

  let payment
  try {
    payment = await getPayment(n.paymentId)
  } catch (err) {
    if (!isNotFound(err)) throw err
    // ЮKassa does not know this payment: a forged or mistyped notification.
    log.warn('webhook for unknown payment', { paymentId: n.paymentId })
    throw new WebhookReply(HTTP_STATUS_BAD_REQUEST)
  }

  if (payment.status !== PAYMENT_EVENT_STATUS[n.event]) {
    log.warn('webhook status differs from API', { paymentId: n.paymentId, event: n.event, apiStatus: payment.status })
  }

  if (payment.status === 'canceled') {
    return { paymentId: n.paymentId, status: 'canceled', amountKopecks: payment.amountKopecks ?? 0, orderId: payment.orderId }
  }
  if (payment.status !== 'succeeded') return null // pending / waiting_for_capture: the reconciliation job settles it later

  if (payment.amountKopecks === undefined) {
    // Money may be taken but there is nothing to check it against — needs a human. No retry: one alert.
    log.error(`webhook payment has no amount: payment ${n.paymentId}`, { paymentId: n.paymentId })
    return null
  }
  return { paymentId: n.paymentId, status: 'succeeded', amountKopecks: payment.amountKopecks, orderId: payment.orderId }
}

export async function POST(req: Request): Promise<NextResponse> {
  const verifyIp = process.env.YOOKASSA_VERIFY_IP !== 'false'
  if (verifyIp) {
    const allowlist = await getIpAllowlist()
    // Shared helper: X-Real-IP from nginx, else the LAST X-Forwarded-For entry (the leftmost ones are client-controlled).
    const clientIp = getClientIp(req)
    if (!isIpInRanges(clientIp, allowlist)) {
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

  if (isPaymentEvent(event)) {
    try {
      const input = await resolvePayment({
        event,
        paymentId: object.id,
        amountValue: object.amount.value,
        orderId: object.metadata?.orderId,
      })
      if (input) await applyPaymentResult(input)
    } catch (err) {
      if (err instanceof WebhookReply) return NextResponse.json({ error: 'Unknown payment' }, { status: err.status })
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
