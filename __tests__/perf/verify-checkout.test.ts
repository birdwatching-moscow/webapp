import { describe, it, expect } from 'vitest'
import { evaluateCheckout } from '@/perf/scripts/verify-checkout'

// performance-testing SC7: the DB state after a checkout rush.

const held = (userId: string, quantity = 1, status = 'PENDING') => ({ userId, status, quantity })

const ok = {
  expectedWinners: 3,
  capacity: 3,
  orders: [held('u1'), held('u2', 1, 'AWAITING_PAYMENT'), held('u3')],
  ticketCount: 0,
}

describe('evaluateCheckout', () => {
  it('passes for exactly the expected held orders, within capacity, nothing paid', () => {
    expect(evaluateCheckout(ok)).toEqual({ pass: true, reasons: [] })
  })

  it('fails when there are more held orders than expected (oversold)', () => {
    const result = evaluateCheckout({ ...ok, orders: [...ok.orders, held('u4')] })
    expect(result.pass).toBe(false)
    expect(result.reasons).toContain('expected 3 held orders, got 4')
    expect(result.reasons).toContain('held seats 4 exceed capacity 3')
  })

  it('fails when fewer orders were held than expected', () => {
    const result = evaluateCheckout({ ...ok, orders: ok.orders.slice(0, 2) })
    expect(result.pass).toBe(false)
    expect(result.reasons).toContain('expected 3 held orders, got 2')
    expect(result.reasons).toContain('expected 3 held seats, got 2')
  })

  it('counts only holding orders (PENDING, AWAITING_PAYMENT)', () => {
    const result = evaluateCheckout({ ...ok, orders: [...ok.orders, held('u9', 1, 'FAILED')] })
    expect(result.pass).toBe(true)
  })

  it('fails when tickets exist (something was paid)', () => {
    const result = evaluateCheckout({ ...ok, ticketCount: 1 })
    expect(result.pass).toBe(false)
    expect(result.reasons).toContain('expected 0 tickets, got 1')
  })

  it('fails when one user holds more than one order', () => {
    const result = evaluateCheckout({ ...ok, orders: [held('u1'), held('u1'), held('u3')] })
    expect(result.pass).toBe(false)
    expect(result.reasons).toContain('user u1 holds 2 orders')
  })

  it('fails when a held order has quantity ≠ 1, as the rush only buys one ticket', () => {
    const result = evaluateCheckout({ ...ok, orders: [held('u1', 2), held('u2')], capacity: 3 })
    expect(result.pass).toBe(false)
    expect(result.reasons).toContain('expected 3 held orders, got 2')
  })
})
