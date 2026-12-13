import type { OrderStatus } from '@/generated/prisma/client'
import { ORDER_STATUS_LABELS } from '@/lib/orderStatus'
import { formatKopecksShort } from '@/utils/formatMoney'
import { describePaymentIssue } from '@/lib/admin/paymentIssueText'

export type PurchaseOrder = {
  id: string
  createdAt: Date
  status: OrderStatus
  expiresAt: Date
  totalKopecks: number
  paymentIssue: string | null
  paymentIssueResolvedAt?: Date | null
  paymentIssueResolution?: string | null
  orderItems: {
    quantity: number
    unitPriceKopecks: number
    hasBinoculars: boolean | null
    ticketTypeName: string | null
    walk: { id: string; title: string; startsAt: Date }
  }[]
}

export type PurchaseRow = {
  id: string
  createdAt: string
  walks: { id: string; title: string; startsAt: string }[]
  ticketLines: string[]
  total: string
  status: OrderStatus
  statusLabel: string
  paymentIssue: string | null
  /** Set when an admin marked the issue resolved: their comment. */
  paymentIssueResolution: string | null
}

const OPEN_STATUSES: readonly OrderStatus[] = ['PENDING', 'AWAITING_PAYMENT']

/** Orders expire lazily: the row keeps its open status after the payment window closes. */
export const effectiveOrderStatus = (status: OrderStatus, expiresAt: Date, now: Date): OrderStatus =>
  OPEN_STATUSES.includes(status) && expiresAt <= now ? 'EXPIRED' : status

export function formatTicketLine(item: PurchaseOrder['orderItems'][number]): string {
  const base = item.ticketTypeName
    ? `«${item.ticketTypeName}» × ${item.quantity}`
    : `${item.quantity} × ${formatKopecksShort(item.unitPriceKopecks)}`
  return item.hasBinoculars ? `${base}, с биноклем` : base
}

export function toPurchaseRow(order: PurchaseOrder, now: Date = new Date()): PurchaseRow {
  const walks = new Map<string, PurchaseRow['walks'][number]>()
  for (const { walk } of order.orderItems) {
    if (!walks.has(walk.id)) {
      walks.set(walk.id, { id: walk.id, title: walk.title, startsAt: walk.startsAt.toISOString() })
    }
  }

  const status = effectiveOrderStatus(order.status, order.expiresAt, now)

  return {
    id: order.id,
    createdAt: order.createdAt.toISOString(),
    walks: [...walks.values()],
    ticketLines: order.orderItems.map(formatTicketLine),
    total: formatKopecksShort(order.totalKopecks),
    status,
    statusLabel: ORDER_STATUS_LABELS[status],
    // In Russian for admins; the stored English text stays for logs and alerts
    paymentIssue: order.paymentIssue && describePaymentIssue(order.paymentIssue, [...walks.values()]),
    paymentIssueResolution: order.paymentIssueResolvedAt ? (order.paymentIssueResolution ?? '') : null,
  }
}
