import type { OrderStatus } from '@/generated/prisma/client'
import { HOLDING_ORDER_STATUSES } from '@/lib/orderStatus'

/** Where a walk purchase stands, as the admin needs it: a ticket, a held seat, or a purchase that didn't go through. */
export type PurchaseState = 'paid' | 'held' | 'failed'

const isHolding = (status: OrderStatus) => (HOLDING_ORDER_STATUSES as readonly OrderStatus[]).includes(status)

/**
 * A hold counts only while `expiresAt` is in the future: checkout counts taken seats the same way, and an
 * ended hold keeps its PENDING / AWAITING_PAYMENT status until the reconcile job runs.
 */
export function purchaseState(status: OrderStatus, expiresAt: Date, now: Date): PurchaseState {
  if (status === 'PAID') return 'paid'
  if (isHolding(status) && expiresAt.getTime() > now.getTime()) return 'held'
  return 'failed'
}

const holdUntil = (expiresAt: Date, timeZone: string) =>
  expiresAt.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone })

/** Label for a state already decided (the server decides it; the tab must not re-decide with the browser clock). */
export function labelForState(state: PurchaseState, status: OrderStatus, expiresAt: Date, timeZone: string): string {
  if (state === 'paid') return 'Оплачен'
  if (state === 'held') return `Бронь до ${holdUntil(expiresAt, timeZone)}`
  if (status === 'FAILED') return 'Ошибка оплаты'
  if (status === 'EXPIRED') return 'Бронь истекла'
  return 'Не оплачен'
}

export function purchaseStateLabel({ status, expiresAt, now, timeZone }: {
  status: OrderStatus
  expiresAt: Date
  now: Date
  timeZone: string
}): string {
  return labelForState(purchaseState(status, expiresAt, now), status, expiresAt, timeZone)
}
