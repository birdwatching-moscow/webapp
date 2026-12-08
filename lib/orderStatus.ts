import type { OrderStatus } from '@/generated/prisma/client'

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  PAID:             'Оплачен',
  PENDING:          'Ожидает',
  AWAITING_PAYMENT: 'Ожидает оплаты',
  FAILED:           'Ошибка',
  EXPIRED:          'Истёк',
}
