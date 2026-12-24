import type { StartPaymentParams } from '@/types/robokassa'

export type CheckoutErrorCode = 'CAPACITY_EXCEEDED' | 'INVALID_TICKET_TYPE' | 'WALK_NOT_FOUND' | 'WALK_UNAVAILABLE'

export const CHECKOUT_ERROR_CODE = {
  capacityExceeded:   'CAPACITY_EXCEEDED',
  invalidTicketType:  'INVALID_TICKET_TYPE',
  walkNotFound:       'WALK_NOT_FOUND',
  walkUnavailable:    'WALK_UNAVAILABLE',
} as const satisfies Record<string, CheckoutErrorCode>

export interface WalkSnapshot {
  id: string
  title: string
  priceKopecks: number
  capacity: number
  status: string
  startsAt: Date
}

export interface CreatedOrder {
  id: string
  totalKopecks: number
  /** Robokassa InvId, assigned by the database on insert. */
  paymentInvId: bigint
  expiresAt: Date
}

/** What POST /api/checkout returns for the client to open the Robokassa iframe. */
export interface CheckoutPayment {
  mode: 'stub' | 'test' | 'live'
  params: StartPaymentParams
  /** Stub mode only: the same-origin dev page the widget shows instead of Robokassa. */
  stubUrl?: string
}

export interface CheckoutSuccessResponse {
  orderId: string
  payment: CheckoutPayment
}

export interface OrderLineItem {
  walkId: string
  title: string
  quantity: number
  unitPriceKopecks: number
}
