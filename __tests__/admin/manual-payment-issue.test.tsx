import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// The walk «Билеты» tab marks purchases «Требует проверки»; admins need the causes and what to do,
// one click away from the tab.

const { getWalkPurchasesMock } = vi.hoisted(() => ({ getWalkPurchasesMock: vi.fn() }))
vi.mock('@/app/admin/walks/_actions', () => ({
  getWalkPurchases: getWalkPurchasesMock,
  exportWalkParticipants: vi.fn(),
}))

import { MANUAL_SECTIONS, PAYMENT_ISSUE_HELP_ID } from '@/lib/admin/manualContent'
import { ManualSection } from '@/components/admin/manual/ManualSection'
import { WalkTicketsTab } from '@/app/admin/walks/_sections/WalkTicketsTab'
import type { WalkPurchaseRow } from '@/app/admin/walks/_actions'

const ordersSection = () => {
  const section = MANUAL_SECTIONS.find(s => s.id === 'orders')
  expect(section).toBeDefined()
  return section!
}
const paymentIssueStep = () => ordersSection().steps.find(s => s.id === PAYMENT_ISSUE_HELP_ID)

describe('manual: why an order «Требует проверки»', () => {
  it('the anchor id is payment-issue', () => {
    expect(PAYMENT_ISSUE_HELP_ID).toBe('payment-issue')
  })

  it('the «Покупки» section has the step, with a title naming the badge', () => {
    expect(paymentIssueStep()?.title).toBe('Почему заказ «Требует проверки» и что делать')
  })

  it('explains both causes: overselling after a late payment, and an amount mismatch', () => {
    const text = paymentIssueStep()!.items.join('\n')
    expect(text).toMatch(/мест продано больше, чем есть/)
    expect(text).toMatch(/15 минут/)
    expect(text).toMatch(/сумма оплаты не совпала с суммой заказа/i)
  })

  it('says what to do and how to close it', () => {
    const text = paymentIssueStep()!.items.join('\n')
    expect(text).toMatch(/возврат/)
    expect(text).toContain('«Отметить решённым»')
  })
})

describe('manual page: a step can be linked to', () => {
  it('renders the step with its id, so /admin/help#payment-issue scrolls to it', () => {
    render(<ManualSection section={ordersSection()} />)
    const step = document.getElementById(PAYMENT_ISSUE_HELP_ID)
    expect(step).not.toBeNull()
    expect(within(step!).getByRole('heading', { level: 3 })).toHaveTextContent('Почему заказ «Требует проверки» и что делать')
  })

  it('steps without an id get none', () => {
    render(<ManualSection section={{ ...ordersSection(), steps: [{ title: 'Без якоря', items: ['пункт'] }] }} />)
    expect(screen.getByRole('heading', { name: 'Без якоря' }).closest('[id]')?.tagName).toBe('SECTION')
  })

  it('a linked step is not hidden under the top of the page when scrolled to', () => {
    const css = readFileSync(join(process.cwd(), 'components', 'admin', 'manual', 'Manual.module.css'), 'utf8')
    expect(css).toMatch(/\.steps\s*\{[^}]*scroll-margin-top:/)
  })
})

const row = (over: Partial<WalkPurchaseRow>): WalkPurchaseRow => ({
  orderId: 'o-1', buyerName: 'Анна', buyerEmail: 'anna@test.com', ticketTypeName: null, quantity: 1,
  amountKopecks: 150_000, orderStatus: 'PAID', state: 'paid', createdAt: '2026-12-01T10:00:00.000Z',
  paidAt: '2026-12-01T10:05:00.000Z', expiresAt: '2026-12-01T10:15:00.000Z', hasBinoculars: null,
  needsCheck: false, ...over,
})

describe('walk «Билеты» tab: link to the explanation', () => {
  it('appears when a purchase needs checking, and leads to /admin/help#payment-issue', async () => {
    getWalkPurchasesMock.mockResolvedValue({ capacity: 10, rows: [row({ needsCheck: true })] })
    render(<WalkTicketsTab walkId="walk-1" />)
    const link = await screen.findByRole('link', { name: 'Что значит «Требует проверки»?' })
    expect(link).toHaveAttribute('href', '/admin/help#payment-issue')
  })

  it('is not shown when nothing needs checking', async () => {
    getWalkPurchasesMock.mockResolvedValue({ capacity: 10, rows: [row({})] })
    render(<WalkTicketsTab walkId="walk-1" />)
    await screen.findByRole('table')
    expect(screen.queryByRole('link', { name: 'Что значит «Требует проверки»?' })).toBeNull()
  })
})
