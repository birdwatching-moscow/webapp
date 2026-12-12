import { prisma } from '@/lib/prisma'
import { getPayment } from '@/lib/payments/yookassa'
import { applyPaymentResult } from '@/lib/payments/applyPaymentResult'
import { createAppLogger } from '@/lib/appLogger'
import {
  HTTP_STATUS_TOO_MANY_REQUESTS,
  RECONCILE_BATCH_SIZE,
  RECONCILE_CALL_DELAY_MS,
  RECONCILE_LOOKBACK_HOURS,
  RECONCILE_MIN_AGE_MINUTES,
} from '@/lib/constants'

const log = createAppLogger('payments:reconcile')

const MS_PER_MINUTE = 60_000
const MS_PER_HOUR = 60 * MS_PER_MINUTE

export type ReconcileCounts = { checked: number; paid: number; canceled: number; pending: number; failed: number }
export type ReconcileResult = ReconcileCounts | { skipped: true }

type Candidate = { id: string; yooKassaPaymentId: string | null }

declare global {
  var _reconcilePaymentsRunning: boolean | undefined
}

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))

const isRateLimited = (err: unknown): boolean =>
  typeof err === 'object' && err !== null && 'status' in err && err.status === HTTP_STATUS_TOO_MANY_REQUESTS

/** Asks ЮKassa about one order and settles it the way the missed webhook would have. */
async function reconcileOrder(orderId: string, paymentId: string, counts: ReconcileCounts): Promise<void> {
  const payment = await getPayment(paymentId)

  if (payment.status === 'succeeded') {
    if (payment.amountKopecks === undefined) {
      throw new Error('ЮKassa returned no amount for a succeeded payment')
    }
    const outcome = await applyPaymentResult({
      paymentId, status: 'succeeded', amountKopecks: payment.amountKopecks, orderId,
    })
    if (outcome === 'paid') {
      counts.paid++
      // Order id in the message: alert emails are de-duplicated per message, each stuck payment needs its own.
      log.error(`payment reconciled after missed webhook: order ${orderId}`, {
        orderId, paymentId, amountKopecks: payment.amountKopecks,
      })
    }
    return
  }

  if (payment.status === 'canceled') {
    const outcome = await applyPaymentResult({
      paymentId, status: 'canceled', amountKopecks: payment.amountKopecks ?? 0, orderId,
    })
    if (outcome === 'canceled') {
      counts.canceled++
      log.warn('payment canceled reconciled after missed webhook', { orderId, paymentId })
    }
    return
  }

  counts.pending++ // pending / waiting_for_capture: the buyer may still pay
}

async function runReconciliation(now: Date): Promise<ReconcileCounts> {
  const counts: ReconcileCounts = { checked: 0, paid: 0, canceled: 0, pending: 0, failed: 0 }

  const candidates: Candidate[] = await prisma.order.findMany({
    where: {
      status: { in: ['PENDING', 'AWAITING_PAYMENT'] },
      yooKassaPaymentId: { not: null },
      // Already flagged (amount mismatch): reported once and waiting for an admin — don't ask ЮKassa again.
      paymentIssue: null,
      createdAt: {
        gte: new Date(now.getTime() - RECONCILE_LOOKBACK_HOURS * MS_PER_HOUR),
        lte: new Date(now.getTime() - RECONCILE_MIN_AGE_MINUTES * MS_PER_MINUTE),
      },
    },
    orderBy: { createdAt: 'desc' },
    take: RECONCILE_BATCH_SIZE,
    select: { id: true, yooKassaPaymentId: true },
  })

  if (candidates.length >= RECONCILE_BATCH_SIZE) {
    log.warn('payment reconciliation batch full', { batchSize: RECONCILE_BATCH_SIZE })
  }

  for (const [index, { id: orderId, yooKassaPaymentId: paymentId }] of candidates.entries()) {
    if (!paymentId) continue
    if (index > 0) await sleep(RECONCILE_CALL_DELAY_MS) // strictly sequential, paced calls to ЮKassa

    counts.checked++
    try {
      await reconcileOrder(orderId, paymentId, counts)
    } catch (err) {
      counts.failed++
      log.error(`payment reconciliation failed for order ${orderId}`, { orderId, paymentId, err })
      if (isRateLimited(err)) break // ЮKassa asked us to slow down — the next run continues
    }
  }

  return counts
}

/**
 * Finds recent unpaid orders whose ЮKassa payment may have succeeded without the webhook
 * arriving, and settles them through applyPaymentResult. Read-only towards ЮKassa.
 * A second call while one is running returns `{ skipped: true }`.
 */
export async function reconcilePayments(now: Date = new Date()): Promise<ReconcileResult> {
  if (globalThis._reconcilePaymentsRunning) return { skipped: true }
  globalThis._reconcilePaymentsRunning = true
  try {
    return await runReconciliation(now)
  } finally {
    globalThis._reconcilePaymentsRunning = false
  }
}
