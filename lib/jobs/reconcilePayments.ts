import { prisma } from '@/lib/prisma'
import { env } from '@/lib/env'
import { getOpState } from '@/lib/payments/robokassa/opState'
import { parseOutSum } from '@/lib/payments/money'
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

type Candidate = { id: string; paymentInvId: bigint }

declare global {
  var _reconcilePaymentsRunning: boolean | undefined
}

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))

const isRateLimited = (err: unknown): boolean =>
  typeof err === 'object' && err !== null && 'status' in err && err.status === HTTP_STATUS_TOO_MANY_REQUESTS

/** Asks Robokassa about one order and settles it the way the missed callback would have. */
async function reconcileOrder({ id: orderId, paymentInvId }: Candidate, counts: ReconcileCounts): Promise<void> {
  const invId = paymentInvId.toString()
  const state = await getOpState(paymentInvId)

  if (state.status === 'succeeded') {
    const amountKopecks = state.outSum === undefined ? undefined : parseOutSum(state.outSum)
    if (amountKopecks === undefined) {
      throw new Error('Robokassa returned no valid OutSum for a completed operation')
    }
    const outcome = await applyPaymentResult({
      invId: paymentInvId, status: 'succeeded', amountKopecks, orderId, ...(state.opKey !== undefined && { opKey: state.opKey }),
    })
    if (outcome === 'paid') {
      counts.paid++
      // Order id in the message: alert emails are de-duplicated per message, each stuck payment needs its own.
      log.error(`payment reconciled after missed webhook: order ${orderId}`, { orderId, invId, amountKopecks })
    }
    return
  }

  if (state.status === 'canceled' || state.status === 'not-found') {
    // Robokassa sends no cancel notice: an invoice it canceled, or never saw (buyer closed the form), fails here.
    const outcome = await applyPaymentResult({ invId: paymentInvId, status: 'canceled', amountKopecks: 0, orderId })
    if (outcome === 'canceled') {
      counts.canceled++
      log.warn('payment canceled reconciled after missed webhook', { orderId, invId })
    }
    return
  }

  counts.pending++ // the buyer may still pay
}

async function runReconciliation(now: Date): Promise<ReconcileCounts> {
  const counts: ReconcileCounts = { checked: 0, paid: 0, canceled: 0, pending: 0, failed: 0 }

  const candidates: Candidate[] = await prisma.order.findMany({
    where: {
      status: { in: ['PENDING', 'AWAITING_PAYMENT'] },
      // Already flagged (amount mismatch): reported once and waiting for an admin — don't ask Robokassa again.
      paymentIssue: null,
      createdAt: {
        gte: new Date(now.getTime() - RECONCILE_LOOKBACK_HOURS * MS_PER_HOUR),
        lte: new Date(now.getTime() - RECONCILE_MIN_AGE_MINUTES * MS_PER_MINUTE),
      },
    },
    orderBy: { createdAt: 'desc' },
    take: RECONCILE_BATCH_SIZE,
    select: { id: true, paymentInvId: true },
  })

  if (candidates.length >= RECONCILE_BATCH_SIZE) {
    log.warn('payment reconciliation batch full', { batchSize: RECONCILE_BATCH_SIZE })
  }

  for (const [index, candidate] of candidates.entries()) {
    if (index > 0) await sleep(RECONCILE_CALL_DELAY_MS) // strictly sequential, paced calls to Robokassa

    counts.checked++
    try {
      await reconcileOrder(candidate, counts)
    } catch (err) {
      counts.failed++
      log.error(`payment reconciliation failed for order ${candidate.id}`, {
        orderId: candidate.id, invId: candidate.paymentInvId.toString(), err,
      })
      if (isRateLimited(err)) break // Robokassa asked us to slow down — the next run continues
    }
  }

  return counts
}

/**
 * Finds recent unpaid orders whose Robokassa payment may have completed (or been canceled) without
 * the ResultURL callback settling them, and settles them through applyPaymentResult. Read-only towards
 * Robokassa. Live mode only: OpStateExt does not report test payments, and stub has no provider.
 * A second call while one is running returns `{ skipped: true }`.
 */
export async function reconcilePayments(now: Date = new Date()): Promise<ReconcileResult> {
  if (env.ROBOKASSA_MODE !== 'live') return { skipped: true }
  if (globalThis._reconcilePaymentsRunning) return { skipped: true }
  globalThis._reconcilePaymentsRunning = true
  try {
    return await runReconciliation(now)
  } finally {
    globalThis._reconcilePaymentsRunning = false
  }
}
