import { prisma } from '@/lib/prisma'
import { describePaymentIssue, orderWalks } from '@/lib/admin/paymentIssueText'
import { deliverMail } from '@/lib/mail'
import { readAlertRecipients } from '@/lib/alertRecipients'
import { OPEN_PAYMENT_ISSUE_WHERE } from '@/lib/admin/paymentIssue'
import { OPEN_ISSUES_DIGEST_MAX_LISTED, OPEN_ISSUES_DIGEST_MIN_AGE_HOURS } from '@/lib/constants'

const MS_PER_HOUR = 3_600_000

export type OpenIssuesDigestResult = { open: number; listed: number; sent: boolean; orderIds: string[] }

/**
 * Once a day: email the alert recipients a list of payment issues still open on orders created at
 * least 24 h ago (an issue is never flagged before its order exists, so nothing is missed).
 * Sent straight through deliverMail — never log.error/alertSink, which would trip «Error spike».
 * No buyer data in the email. Nothing is sent when there is nothing to review.
 */
export async function sendOpenIssuesDigest(now: Date = new Date()): Promise<OpenIssuesDigestResult> {
  const where = {
    ...OPEN_PAYMENT_ISSUE_WHERE,
    createdAt: { lte: new Date(now.getTime() - OPEN_ISSUES_DIGEST_MIN_AGE_HOURS * MS_PER_HOUR) },
  }

  const [open, orders] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where,
      orderBy: { createdAt: 'asc' }, // the longest-forgotten first
      take: OPEN_ISSUES_DIGEST_MAX_LISTED,
      select: {
        id: true, createdAt: true, paymentIssue: true,
        // Walk names for the Russian issue text (the stored text names walks by id)
        orderItems: { select: { walk: { select: { id: true, title: true } } } },
      },
    }),
  ])
  if (open === 0) return { open: 0, listed: 0, sent: false, orderIds: [] }

  // The email goes to admins: the issue in Russian, not the stored English text
  const items = orders.map(o => ({
    id: o.id,
    issue: describePaymentIssue(o.paymentIssue ?? '', orderWalks(o.orderItems)),
    createdAt: o.createdAt.toISOString(),
  }))
  const { list } = await readAlertRecipients()
  const sent = await deliverMail({
    to: list,
    kind: 'open-issues-digest',
    data: { total: String(open), now: now.toISOString(), items: JSON.stringify(items) },
  })

  return { open, listed: items.length, sent, orderIds: items.map(i => i.id) }
}
