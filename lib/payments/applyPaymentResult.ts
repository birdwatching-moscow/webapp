import { prisma } from '@/lib/prisma'
import { sendMail } from '@/lib/mail'
import { createAppLogger } from '@/lib/appLogger'
import { formatMoscowDayMonth, formatMoscowTime } from '@/lib/moscowTime'
import type { Prisma, OrderStatus } from '@/generated/prisma/client'
import type { ProviderPaymentStatus } from '@/lib/payments/yookassa/types'

const log = createAppLogger('payments:apply-result')

export type { ProviderPaymentStatus }

export interface ApplyPaymentResultInput {
  paymentId: string
  status: ProviderPaymentStatus
  amountKopecks: number
  orderId?: string
}

interface OrderRecord {
  id: string
  userId: string
  status: OrderStatus
  totalKopecks: number
  expiresAt?: Date | null
  paymentIssue?: string | null
}

/**
 * The data for writing a paymentIssue. A new or changed text re-opens an issue an admin had marked
 * resolved; the same text written again (reconcile job, webhook redelivery) keeps the resolution.
 */
const paymentIssueData = (order: OrderRecord, paymentIssue: string) =>
  order.paymentIssue === paymentIssue
    ? { paymentIssue }
    : { paymentIssue, paymentIssueResolvedAt: null, paymentIssueResolvedById: null, paymentIssueResolution: null }

type OversoldWalk = { walkId: string; capacity: number; paidTickets: number }

const MS_PER_MINUTE = 60_000

/** Whole minutes past the payment hold; 0 when the payment was on time. */
const minutesPast = (expiresAt: Date | null | undefined): number =>
  expiresAt ? Math.max(0, Math.floor((Date.now() - expiresAt.getTime()) / MS_PER_MINUTE)) : 0

/** Walks (sorted by id) whose tickets now exceed capacity. Counts every ticket, as checkout does. */
async function findOversoldWalks(tx: Prisma.TransactionClient, walkIds: string[]): Promise<OversoldWalk[]> {
  if (walkIds.length === 0) return []
  const walks = await tx.walk.findMany({ where: { id: { in: walkIds } }, select: { id: true, capacity: true } })
  const oversold: OversoldWalk[] = []
  for (const walk of [...walks].sort((a, b) => a.id.localeCompare(b.id))) {
    const paidTickets = await tx.ticket.count({ where: { walkId: walk.id } })
    if (paidTickets > walk.capacity) oversold.push({ walkId: walk.id, capacity: walk.capacity, paidTickets })
  }
  return oversold
}

/** One alert per order (order id inside the 60-char cooldown key); the email carries only the message. */
function logOversold(orderId: string, oversold: OversoldWalk[], minutesLate: number): void {
  const [first] = oversold
  log.error(
    `walk oversold: order ${orderId} — walk ${first.walkId} has ${first.paidTickets} tickets for capacity ${first.capacity}`,
    {
      orderId,
      walkId: first.walkId,
      capacity: first.capacity,
      paidTickets: first.paidTickets,
      minutesLate,
      ...(oversold.length > 1 && { walks: oversold }),
    },
  )
}

/** What applyPaymentResult did — lets the reconciliation job tell "settled now" from "a webhook beat me". */
export type ApplyPaymentOutcome = 'paid' | 'already-paid' | 'canceled' | 'amount-mismatch' | 'no-order' | 'pending'

type TransactionResult =
  | { outcome: 'paid'; orderId: string; userId: string; oversold: OversoldWalk[]; minutesLate: number }
  | { outcome: Exclude<ApplyPaymentOutcome, 'paid'> }

/**
 * The single state machine the webhook and the payment reconciliation job call.
 * Runs in a transaction, re-reads the order, and is a no-op if the order is already
 * in the target state — safe to call twice with the same notification.
 */
export async function applyPaymentResult(input: ApplyPaymentResultInput): Promise<ApplyPaymentOutcome> {
  const result = await prisma.$transaction(async (tx): Promise<TransactionResult> => {
    const order = await findOrder(tx, input)
    if (!order) {
      if (input.status === 'succeeded') {
        // Money was taken but there is no order to settle — needs a human.
        log.error(`payment ${input.paymentId} succeeded but matches no order — manual review needed`, {
          paymentId: input.paymentId,
          orderId: input.orderId,
          amountKopecks: input.amountKopecks,
        })
      }
      return { outcome: 'no-order' }
    }

    if (input.status === 'pending') return { outcome: 'pending' }
    if (input.status === 'canceled') {
      await handleCanceled(tx, order)
      return { outcome: 'canceled' }
    }
    return handleSucceeded(tx, order, input.amountKopecks, input.paymentId)
  })

  if (result.outcome === 'paid') {
    // After commit, so a rolled-back transaction never alerts; before the mail, which may fail.
    if (result.oversold.length > 0) logOversold(result.orderId, result.oversold, result.minutesLate)
    await sendOrderPaidMail(result.orderId, result.userId)
  }
  return result.outcome
}

// Runs after the transaction has committed — the DB lock is already released,
// so a slow or failing mail dispatch never extends it.
async function sendOrderPaidMail(orderId: string, userId: string): Promise<void> {
  const [user, items] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { email: true } }),
    prisma.orderItem.findMany({
      where: { orderId },
      select: {
        quantity: true,
        walk: {
          select: {
            title: true, startsAt: true, location: true,
            ticketDateTime: true, meetingPoint: true, directions: true, accompaniment: true, importantInfo: true,
          },
        },
      },
    }),
  ])

  if (!user) {
    log.error('order-paid: user not found', { userId })
    return
  }

  const totalTickets = items.reduce((sum, item) => sum + item.quantity, 0)
  const data: Record<string, string> = { orderId, ticketCount: String(totalTickets) }

  const walks = items.map(item => item.walk)
  const uniqueTitles = [...new Set(walks.map(w => w.title))]
  if (uniqueTitles.length === 1 && walks[0]) {
    const walk = walks[0]
    data.eventTitle = walk.title
    data.eventDate = formatMoscowDayMonth(walk.startsAt)
    data.eventTime = formatMoscowTime(walk.startsAt)
    data.location = walk.location
    data.ticketDateTime = walk.ticketDateTime ?? ''
    data.meetingPoint = walk.meetingPoint ?? ''
    data.directions = walk.directions ?? ''
    data.accompaniment = walk.accompaniment ?? ''
    data.importantInfo = walk.importantInfo ?? ''
  }

  await sendMail({ kind: 'order-paid', to: user.email, data })
}

async function findOrder(
  tx: Prisma.TransactionClient,
  input: ApplyPaymentResultInput
): Promise<OrderRecord | null> {
  const byPaymentId = await tx.order.findUnique({ where: { yooKassaPaymentId: input.paymentId } })
  if (byPaymentId) return byPaymentId as OrderRecord

  if (input.orderId) {
    const byOrderId = await tx.order.findUnique({ where: { id: input.orderId } })
    if (byOrderId) return byOrderId as OrderRecord
  }

  return null
}

async function handleCanceled(tx: Prisma.TransactionClient, order: OrderRecord): Promise<void> {
  if (order.status === 'FAILED') return // idempotent
  await tx.order.update({ where: { id: order.id }, data: { status: 'FAILED' } })
}

async function handleSucceeded(
  tx: Prisma.TransactionClient,
  order: OrderRecord,
  amountKopecks: number,
  paymentId: string
): Promise<TransactionResult> {
  // Pessimistic lock — concurrent webhook deliveries queue here; the second one
  // reads the PAID status committed by the first and exits without re-issuing tickets.
  await tx.$executeRaw`SELECT id FROM "Order" WHERE id = ${order.id} FOR UPDATE`
  const fresh = await tx.order.findUnique({ where: { id: order.id }, select: { status: true } })
  if (!fresh || fresh.status === 'PAID') return { outcome: 'already-paid' } // idempotent — already settled

  if (amountKopecks !== order.totalKopecks) {
    const issue = `Amount mismatch: expected ${order.totalKopecks} kopecks, received ${amountKopecks} kopecks`
    // Webhook redeliveries repeat the same mismatch; the stored text tells us it was already reported.
    const alreadyFlagged = order.paymentIssue === issue
    await tx.order.update({ where: { id: order.id }, data: paymentIssueData(order, issue) })

    const context = { orderId: order.id, paymentId, expectedKopecks: order.totalKopecks, receivedKopecks: amountKopecks }
    if (alreadyFlagged) {
      // Info, not error: no second alert email. Must not start like the «payment amount mismatch» alert query.
      log.info(`amount mismatch already flagged for order ${order.id}`, context)
    } else {
      // The customer was charged but gets no tickets — needs a human. The order id is in the message
      // because alert emails are de-duplicated per message, and each mismatch needs its own email.
      log.error(`payment amount mismatch for order ${order.id} — manual review needed`, context)
    }
    return { outcome: 'amount-mismatch' }
  }

  // Honour a successful payment even if our own hold expired — the customer's
  // money was taken, so the order settles regardless of AWAITING_PAYMENT/EXPIRED.
  await tx.order.update({
    where: { id: order.id },
    data: { status: 'PAID', paidAt: new Date() },
  })

  const items = await tx.orderItem.findMany({ where: { orderId: order.id } })
  const walkIds = [...new Set(items.map((item) => item.walkId))].sort()

  // Lock the walks BEFORE inserting tickets: a Ticket insert takes a KEY SHARE lock on its Walk,
  // so locking afterwards could deadlock two payments for the same walk. Ascending id = no cycles.
  for (const walkId of walkIds) {
    await tx.$executeRaw`SELECT id FROM "Walk" WHERE id = ${walkId} FOR UPDATE`
  }

  const ticketsData = items.flatMap((item) =>
    Array.from({ length: item.quantity }, () => ({
      orderId: order.id,
      userId: order.userId,
      walkId: item.walkId,
      hasBinoculars: item.hasBinoculars ?? null,
    }))
  )

  if (ticketsData.length > 0) {
    await tx.ticket.createMany({ data: ticketsData })
  }

  // Detect, don't refuse: the buyer has paid, so tickets stay; the order is flagged for a human.
  const oversold = await findOversoldWalks(tx, walkIds)
  if (oversold.length > 0) {
    await tx.order.update({
      where: { id: order.id },
      data: paymentIssueData(
        order,
        oversold
          .map((w) => `Oversold: walk ${w.walkId} has ${w.paidTickets} paid tickets for capacity ${w.capacity}`)
          .join('; '),
      ),
    })
  }

  return {
    outcome: 'paid',
    orderId: order.id,
    userId: order.userId,
    oversold,
    minutesLate: minutesPast(order.expiresAt),
  }
}
