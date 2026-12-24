import { NextResponse } from 'next/server'
import { createAppLogger } from '@/lib/appLogger'
import {
  HTTP_STATUS_BAD_REQUEST,
  HTTP_STATUS_FORBIDDEN,
  HTTP_STATUS_INTERNAL_SERVER_ERROR,
  HTTP_STATUS_OK,
} from '@/lib/constants'
import { env } from '@/lib/env'
import { getClientIp } from '@/lib/clientIp'
import { applyPaymentResult } from '@/lib/payments/applyPaymentResult'
import { parseOutSum } from '@/lib/payments/money'
import { isRobokassaIp } from '@/lib/payments/robokassa/allowlist'
import { getRobokassaCredentials } from '@/lib/payments/robokassa/credentials'
import { verifyResultSignature } from '@/lib/payments/robokassa/signature'
import { robokassaResultSchema } from '@/lib/validation/payment'

const log = createAppLogger('robokassa:result')

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const PAYMENT_PARAMS = ['OutSum', 'InvId', 'SignatureValue'] as const

/** Robokassa reads only the body: `OK<InvId>` is success, anything else makes it retry. */
const reply = (body: string, status: number): NextResponse =>
  new NextResponse(body, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })

const toRecord = (params: URLSearchParams): Record<string, string> => Object.fromEntries(params.entries())

/**
 * ResultURL: Robokassa's server-to-server notice of a successful payment (there is no cancel notice).
 * Checked in order: source IP, parameters, signature (password #2), then the order via applyPaymentResult.
 */
async function handle(req: Request, params: Record<string, string>): Promise<NextResponse> {
  if (env.ROBOKASSA_VERIFY_IP) {
    // Shared helper: X-Real-IP from nginx, else the LAST X-Forwarded-For entry (the leftmost ones are client-controlled).
    const ip = getClientIp(req)
    if (!isRobokassaIp(ip)) {
      // Warning: scanners hit this too. A burst from real Robokassa IPs means the allowlist is stale.
      log.warn('robokassa result from non-allowlisted IP', { ip })
      return reply('forbidden', HTTP_STATUS_FORBIDDEN)
    }
  }

  if (!PAYMENT_PARAMS.some(name => name in params)) {
    // A probe or the post-deploy smoke test, not a lost payment: no alert.
    log.warn('robokassa result without payment params')
    return reply('bad request', HTTP_STATUS_BAD_REQUEST)
  }

  const parsed = robokassaResultSchema.safeParse(params)
  if (!parsed.success) {
    log.error('robokassa result failed validation', {
      issues: parsed.error.issues.map(issue => `${issue.path.join('.')}: ${issue.message}`),
    })
    return reply('bad request', HTTP_STATUS_BAD_REQUEST)
  }
  const { OutSum: outSum, InvId: invId } = parsed.data

  if (!verifyResultSignature(params, getRobokassaCredentials().password2)) {
    // A forgery, or the hash algorithm / password #2 differs from the cabinet: every callback fails until fixed.
    log.error('robokassa result signature mismatch', { invId })
    return reply('bad sign', HTTP_STATUS_BAD_REQUEST)
  }

  const orderId = params.Shp_orderId
  if (!orderId) {
    log.error(`robokassa result order mismatch: invoice ${invId}`, { invId })
    return reply('bad order', HTTP_STATUS_BAD_REQUEST)
  }

  const amountKopecks = parseOutSum(outSum)
  if (amountKopecks === undefined) {
    // Signed, so really from Robokassa: a human decides. OK stops the retries.
    log.error(`robokassa result has invalid amount: invoice ${invId}`, { invId })
    return reply(`OK${invId}`, HTTP_STATUS_OK)
  }

  try {
    const outcome = await applyPaymentResult({ invId: BigInt(invId), status: 'succeeded', amountKopecks, orderId })
    if (outcome === 'order-mismatch') {
      log.error(`robokassa result order mismatch: invoice ${invId}`, { invId, orderId })
      return reply('bad order', HTTP_STATUS_BAD_REQUEST)
    }
  } catch (err) {
    // 500 makes Robokassa retry. Invoice in the message: one alert email per payment.
    log.error(`robokassa result processing failed for invoice ${invId}`, { invId, err })
    return reply('error', HTTP_STATUS_INTERNAL_SERVER_ERROR)
  }
  // Paid now, already paid, no such order, or an amount mismatch (flagged for a human): no retry either way.
  return reply(`OK${invId}`, HTTP_STATUS_OK)
}

export async function POST(req: Request): Promise<NextResponse> {
  const body = await req.text().catch(() => '')
  return handle(req, toRecord(new URLSearchParams(body)))
}

export async function GET(req: Request): Promise<NextResponse> {
  return handle(req, toRecord(new URL(req.url).searchParams))
}
