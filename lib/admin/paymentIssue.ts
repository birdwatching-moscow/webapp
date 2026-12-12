import { z } from 'zod'
import type { Prisma } from '@/generated/prisma/client'

export const PAYMENT_ISSUE_COMMENT_MAX = 500

export const PAYMENT_ISSUE_ERRORS = {
  forbidden: 'Нет доступа',
  invalidOrder: 'Заказ не найден',
  emptyComment: 'Напишите, что сделано',
  longComment: `Комментарий длиннее ${PAYMENT_ISSUE_COMMENT_MAX} символов`,
  notFound: 'Заказ не найден',
  noIssue: 'У этого заказа нет проблемы с оплатой',
  alreadyResolved: 'Уже отмечено решённым',
  generic: 'Не удалось сохранить, попробуйте ещё раз',
} as const

export const resolvePaymentIssueSchema = z.object({
  orderId: z.uuid(PAYMENT_ISSUE_ERRORS.invalidOrder),
  comment: z
    .string()
    .trim()
    .min(1, PAYMENT_ISSUE_ERRORS.emptyComment)
    .max(PAYMENT_ISSUE_COMMENT_MAX, PAYMENT_ISSUE_ERRORS.longComment),
})

/** Prisma filter for orders whose payment issue nobody has marked resolved. The one definition of «open». */
export const OPEN_PAYMENT_ISSUE_WHERE = {
  paymentIssue: { not: null },
  paymentIssueResolvedAt: null,
} satisfies Prisma.OrderWhereInput

/** An issue needs review until someone marks it resolved. Missing fields (older rows, mocks) count as open. */
export const isPaymentIssueOpen = (order: { paymentIssue: string | null; paymentIssueResolvedAt?: Date | null }): boolean =>
  order.paymentIssue != null && order.paymentIssueResolvedAt == null
