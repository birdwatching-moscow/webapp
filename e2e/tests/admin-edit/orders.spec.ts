import { test, expect } from '../../fixtures'
import type { Page } from '@playwright/test'
import { makeSupportReference } from '@/utils/supportReference'
import { PAYMENT_ISSUE_ERRORS } from '@/lib/admin/paymentIssue'
import { E2E_ADMIN, MISSING_ID, P3_BUYER, P3_ISSUE_ORDER, P3_SOLD_ORDER, P3_SOLD_WALK } from '../../fixtures/seedData'
import { issueState, restoreIssueOrder } from '../../support/adminDb'

// e2e-p3 SC8: finding an order (full id or BW code) and resolving a payment issue. Uses P3's own
// orders only (the shared BUYER_ORDER belongs to the purchase project).

const search = async (page: Page, query: string) => {
  await page.goto('/admin/orders')
  await page.getByLabel('Номер заказа или код BW-XXXX').fill(query)
  await page.getByRole('button', { name: 'Найти', exact: true }).click()
}

test.beforeEach(async ({ db }) => {
  await restoreIssueOrder(db)
})

/** A «label: value» row of the order page. */
const field = (page: Page, label: string) => page.locator('dt', { hasText: new RegExp(`^${label}$`) }).locator('xpath=following-sibling::dd[1]')

test('an order is found by its full id or its BW code', async ({ page }) => {
  await search(page, P3_SOLD_ORDER.id)

  await expect(page).toHaveURL((url) => url.pathname === `/admin/orders/${P3_SOLD_ORDER.id}`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Заказ')
  await expect(field(page, 'Статус')).toContainText('Оплачен')
  await expect(field(page, 'Билетов')).toHaveText('1')
  await expect(field(page, 'Email')).toHaveText(P3_BUYER.email)
  await expect(page.getByRole('button', { name: 'Отметить решённым' })).toHaveCount(0)

  await search(page, makeSupportReference(P3_SOLD_ORDER.id))
  await expect(page.locator(`a[href="/admin/orders/${P3_SOLD_ORDER.id}"]`).first()).toBeVisible()

  await search(page, 'not an order')
  await expect(page.getByText('Не похоже на номер заказа или код BW-XXXX')).toBeVisible()

  await search(page, MISSING_ID)
  await expect(page.getByText('Заказ не найден', { exact: true })).toBeVisible()
})

test('a payment issue is resolved only with a comment', async ({ page, db }) => {
  await page.goto('/admin/orders')
  await page.locator(`a[href="/admin/orders/${P3_ISSUE_ORDER.id}"]`).first().click()

  await expect(page.getByText('Требует проверки', { exact: true })).toBeVisible()
  // The walk is named in the issue text and in the order lines: both link to it
  await expect(page.getByRole('link', { name: P3_SOLD_WALK.title }).first()).toBeVisible()

  const comment = page.getByLabel('Что сделано (комментарий)')
  const resolve = page.getByRole('button', { name: 'Отметить решённым' })
  for (const empty of ['', '   ']) {
    await comment.fill(empty)
    await resolve.click()
    // By id: Next.js also renders a route announcer with role=alert
    await expect(page.locator('#payment-issue-comment-error')).toHaveText(PAYMENT_ISSUE_ERRORS.emptyComment)
  }
  expect((await issueState(db, P3_ISSUE_ORDER.id)).paymentIssueResolvedAt).toBeNull()

  const done = 'Вернули деньги за лишний билет (E2E)'
  await comment.fill(done)
  await resolve.click()

  await expect(page.getByText('Проблема решена', { exact: true })).toBeVisible()
  await expect(page.getByText(done)).toBeVisible()
  await expect.poll(async () => issueState(db, P3_ISSUE_ORDER.id)).toMatchObject({
    paymentIssueResolvedById: E2E_ADMIN.id,
    paymentIssueResolution: done,
  })
  expect((await issueState(db, P3_ISSUE_ORDER.id)).paymentIssueResolvedAt).not.toBeNull()

  await page.goto('/admin/orders')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Покупки')
  await expect(page.locator(`a[href="/admin/orders/${P3_ISSUE_ORDER.id}"]`)).toHaveCount(0)
})
