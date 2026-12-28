'use server'
import { revalidatePath } from 'next/cache'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { createAppLogger } from '@/lib/appLogger'
import { isAdmin } from '@/lib/auth/permissions'
import { PAYMENT_ISSUE_ERRORS, resolvePaymentIssueSchema } from '@/lib/admin/paymentIssue'
import { ROUTES } from '@/utils/routes'

const log = createAppLogger('admin:audit')

export type ResolvePaymentIssueState = { ok: true } | { ok: false; error: string } | null

const failed = (error: string): ResolvePaymentIssueState => ({ ok: false, error })

/** Why nothing was updated: read only to pick the message. */
async function explainNoUpdate(orderId: string): Promise<string> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { paymentIssue: true, paymentIssueResolvedAt: true },
  })
  if (!order) return PAYMENT_ISSUE_ERRORS.notFound
  if (order.paymentIssue == null) return PAYMENT_ISSUE_ERRORS.noIssue
  return PAYMENT_ISSUE_ERRORS.alreadyResolved
}

/**
 * ADMIN or SUPERADMIN: mark an order's payment issue resolved with a short comment. Only records the
 * outcome — refunds happen in the Robokassa cabinet. One conditional update, so two admins pressing at
 * once cannot both "win". The audit line carries ids only, never the comment or the issue text.
 */
export async function resolvePaymentIssue(
  _prev: ResolvePaymentIssueState,
  formData: FormData,
): Promise<ResolvePaymentIssueState> {
  const session = await auth()
  if (!session || !isAdmin(session.user.role)) return failed(PAYMENT_ISSUE_ERRORS.forbidden)
  const actorId = session.user.id

  const parsed = resolvePaymentIssueSchema.safeParse({
    orderId: String(formData.get('orderId') ?? ''),
    comment: String(formData.get('comment') ?? ''),
  })
  if (!parsed.success) return failed(parsed.error.issues[0]?.message ?? PAYMENT_ISSUE_ERRORS.generic)
  const { orderId, comment } = parsed.data

  try {
    const { count } = await prisma.order.updateMany({
      where: { id: orderId, paymentIssue: { not: null }, paymentIssueResolvedAt: null },
      data: { paymentIssueResolvedAt: new Date(), paymentIssueResolvedById: actorId, paymentIssueResolution: comment },
    })
    if (count === 0) return failed(await explainNoUpdate(orderId))
  } catch (err) {
    log.error('resolving a payment issue failed', {
      actorId,
      orderId,
      errorName: err instanceof Error ? err.name : typeof err,
      ...(typeof err === 'object' && err !== null && 'code' in err && { errorCode: String(err.code) }),
    })
    return failed(PAYMENT_ISSUE_ERRORS.generic)
  }

  log.warn('admin action: payment issue resolved', { actorId, orderId })
  revalidatePath(ROUTES.admin.orders)
  revalidatePath(`${ROUTES.admin.orders}/${orderId}`)
  revalidatePath(`${ROUTES.admin.users}/[id]`, 'page')
  return { ok: true }
}
