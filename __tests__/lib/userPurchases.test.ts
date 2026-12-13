import { describe, it, expect } from 'vitest'
import {
  effectiveOrderStatus,
  formatTicketLine,
  toPurchaseRow,
  type PurchaseOrder,
} from '@/lib/admin/userPurchases'
import { ORDER_STATUS_LABELS } from '@/lib/orderStatus'

// Intl uses a non-breaking space as the thousands separator
const plain = (s: string) => s.replace(/\s/g, ' ')

const NOW = new Date('2026-12-10T12:00:00Z')
const PAST = new Date('2026-12-10T11:00:00Z')
const FUTURE = new Date('2026-12-10T13:00:00Z')

const WALK = { id: 'walk-1', title: 'Лесная прогулка', startsAt: new Date('2026-12-20T07:00:00Z') }

const item = (over: Partial<PurchaseOrder['orderItems'][number]> = {}) => ({
  quantity: 2,
  unitPriceKopecks: 150000,
  hasBinoculars: false,
  ticketTypeName: 'Взрослый',
  walk: WALK,
  ...over,
})

const order = (over: Partial<PurchaseOrder> = {}): PurchaseOrder => ({
  id: 'order-1',
  createdAt: new Date('2026-12-08T22:30:00Z'),
  status: 'PAID',
  expiresAt: PAST,
  totalKopecks: 300000,
  paymentIssue: null,
  orderItems: [item()],
  ...over,
})

describe('ORDER_STATUS_LABELS', () => {
  it('labels every order status in Russian', () => {
    expect(ORDER_STATUS_LABELS).toEqual({
      PAID: 'Оплачен',
      PENDING: 'Ожидает',
      AWAITING_PAYMENT: 'Ожидает оплаты',
      FAILED: 'Ошибка',
      EXPIRED: 'Истёк',
    })
  })
})

describe('formatTicketLine', () => {
  it('stored type name → «Взрослый» × 2', () => {
    expect(formatTicketLine(item())).toBe('«Взрослый» × 2')
  })

  it('no stored type (historical order) → quantity × unit price', () => {
    expect(plain(formatTicketLine(item({ ticketTypeName: null })))).toBe('2 × 1 500 ₽')
  })

  it('appends binoculars when requested', () => {
    expect(formatTicketLine(item({ hasBinoculars: true }))).toBe('«Взрослый» × 2, с биноклем')
    expect(plain(formatTicketLine(item({ ticketTypeName: null, hasBinoculars: true })))).toBe('2 × 1 500 ₽, с биноклем')
  })

  it('binoculars unknown (null) adds nothing', () => {
    expect(formatTicketLine(item({ hasBinoculars: null }))).toBe('«Взрослый» × 2')
  })
})

describe('effectiveOrderStatus', () => {
  it.each(['AWAITING_PAYMENT', 'PENDING'] as const)('%s past its payment window → EXPIRED', (status) => {
    expect(effectiveOrderStatus(status, PAST, NOW)).toBe('EXPIRED')
  })

  it.each(['AWAITING_PAYMENT', 'PENDING'] as const)('%s still within its window → unchanged', (status) => {
    expect(effectiveOrderStatus(status, FUTURE, NOW)).toBe(status)
  })

  it.each(['PAID', 'FAILED', 'EXPIRED'] as const)('%s is final, regardless of expiresAt', (status) => {
    expect(effectiveOrderStatus(status, PAST, NOW)).toBe(status)
  })
})

describe('toPurchaseRow', () => {
  it('PAID → «Оплачен»', () => {
    expect(toPurchaseRow(order(), NOW).statusLabel).toBe('Оплачен')
  })

  it('AWAITING_PAYMENT past expiresAt → «Истёк»; within window → «Ожидает оплаты»', () => {
    expect(toPurchaseRow(order({ status: 'AWAITING_PAYMENT', expiresAt: PAST }), NOW).statusLabel).toBe('Истёк')
    expect(toPurchaseRow(order({ status: 'AWAITING_PAYMENT', expiresAt: FUTURE }), NOW).statusLabel).toBe('Ожидает оплаты')
  })

  it('formats the total in rubles', () => {
    expect(plain(toPurchaseRow(order({ totalKopecks: 150000 }), NOW).total)).toBe('1 500 ₽')
    expect(plain(toPurchaseRow(order({ totalKopecks: 150050 }), NOW).total)).toBe('1 500,50 ₽')
  })

  it('passes the payment issue through', () => {
    // Changed with human OK (walk-all-tickets): an unrecognised issue text is explained in Russian
    expect(toPurchaseRow(order({ paymentIssue: 'amount mismatch' }), NOW).paymentIssue).toBe(
      'Проблема с оплатой, которую сайт не смог расшифровать. Передайте разработчикам текст: «amount mismatch».',
    )
    expect(toPurchaseRow(order(), NOW).paymentIssue).toBeNull()
  })

  // walk-all-tickets: admins don't read English
  it('shows a known issue in Russian, with the walk name from the order', () => {
    const walkId = order().orderItems[0].walk.id
    const title = order().orderItems[0].walk.title
    expect(toPurchaseRow(order({ paymentIssue: `Oversold: walk ${walkId} has 11 paid tickets for capacity 10` }), NOW).paymentIssue)
      .toBe(`Мест продано больше, чем есть: на прогулке «${title}» оплаченных билетов — 11, а мест — 10.`)
  })

  it('several items for one walk → the walk once, one ticket line per item', () => {
    const row = toPurchaseRow(order({
      orderItems: [item(), item({ ticketTypeName: 'Детский', quantity: 1 })],
    }), NOW)
    expect(row.walks).toEqual([{ id: 'walk-1', title: 'Лесная прогулка', startsAt: WALK.startsAt.toISOString() }])
    expect(row.ticketLines).toEqual(['«Взрослый» × 2', '«Детский» × 1'])
  })

  it('items for different walks → each walk listed once, in order', () => {
    const other = { id: 'walk-2', title: 'Речная прогулка', startsAt: new Date('2026-12-21T07:00:00Z') }
    const row = toPurchaseRow(order({
      orderItems: [item(), item({ walk: other }), item({ ticketTypeName: 'Детский' })],
    }), NOW)
    expect(row.walks.map(w => w.id)).toEqual(['walk-1', 'walk-2'])
  })

  it('serialises dates as ISO strings for the client', () => {
    const row = toPurchaseRow(order(), NOW)
    expect(row.id).toBe('order-1')
    expect(row.createdAt).toBe('2026-12-08T22:30:00.000Z')
  })
})
