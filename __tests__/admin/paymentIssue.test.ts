import { describe, it, expect } from 'vitest'
import { PAYMENT_ISSUE_COMMENT_MAX, resolvePaymentIssueSchema, isPaymentIssueOpen } from '@/lib/admin/paymentIssue'

const UUID = '3f2b8c1e-aaaa-4bbb-8ccc-1234567890ab'

describe('resolvePaymentIssueSchema (SC-1)', () => {
  it('accepts a uuid and trims the comment', () => {
    const parsed = resolvePaymentIssueSchema.safeParse({ orderId: UUID, comment: '  Вернули деньги  ' })
    expect(parsed.success).toBe(true)
    expect(parsed.data?.comment).toBe('Вернули деньги')
  })

  it('accepts exactly 500 characters', () => {
    expect(PAYMENT_ISSUE_COMMENT_MAX).toBe(500)
    expect(resolvePaymentIssueSchema.safeParse({ orderId: UUID, comment: 'я'.repeat(500) }).success).toBe(true)
  })

  it.each([
    ['a non-uuid order id', { orderId: 'order-1', comment: 'ok' }],
    ['an empty comment', { orderId: UUID, comment: '' }],
    ['a whitespace-only comment', { orderId: UUID, comment: '   ' }],
    ['a 501-character comment', { orderId: UUID, comment: 'я'.repeat(501) }],
  ])('rejects %s', (_label, input) => {
    expect(resolvePaymentIssueSchema.safeParse(input).success).toBe(false)
  })
})

describe('isPaymentIssueOpen', () => {
  it.each([
    [{ paymentIssue: 'Oversold: …', paymentIssueResolvedAt: null }, true],
    [{ paymentIssue: 'Oversold: …' }, true],
    [{ paymentIssue: 'Oversold: …', paymentIssueResolvedAt: new Date() }, false],
    [{ paymentIssue: null, paymentIssueResolvedAt: null }, false],
  ])('%j → %s', (order, open) => {
    expect(isPaymentIssueOpen(order)).toBe(open)
  })
})
