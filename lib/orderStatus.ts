import type { OrderStatus } from '@/generated/prisma/client'

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  PAID:             'Оплачен',
  PENDING:          'Ожидает',
  AWAITING_PAYMENT: 'Ожидает оплаты',
  FAILED:           'Ошибка',
  EXPIRED:          'Истёк',
}

/**
 * Unpaid orders whose seats are held until `expiresAt`. PENDING counts too: an order is PENDING
 * while the buyer is on the Robokassa payment form, and without a hold two buyers could take the last seat.
 */
export const HOLDING_ORDER_STATUSES = ['PENDING', 'AWAITING_PAYMENT'] as const satisfies readonly OrderStatus[]
