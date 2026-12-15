import { test, expect } from '../../fixtures'
import type { Page } from '@playwright/test'
import { ConfirmDialog } from '../../pages/ConfirmDialog'
import { E2E_ADMIN, P3_USER_BLOCK } from '../../fixtures/seedData'
import { restoreUser, userState } from '../../support/adminDb'
import { mintSessionCookie } from '../../support/sessionCookie'

// e2e-p3 SC10: an ADMIN blocks a user; the user's open session ends at once and stays ended after
// unblocking (the session version moved on). What an ADMIN may not do is not offered.

test.beforeEach(async ({ db }) => {
  await restoreUser(db, P3_USER_BLOCK)
})

const row = (page: Page, email: string) => page.getByRole('row').filter({ hasText: email })

test('blocking ends the open session, and unblocking does not bring it back', async ({ page, db, browser, baseURL }) => {
  const userContext = await browser.newContext({ baseURL })
  await userContext.addCookies([
    await mintSessionCookie({ user: P3_USER_BLOCK, sessionVersion: 0, baseURL: baseURL!, secret: process.env.AUTH_SECRET! }),
  ])
  const userPage = await userContext.newPage()
  await userPage.goto('/profile')
  await expect(userPage.getByText(P3_USER_BLOCK.email, { exact: true })).toBeVisible()

  await page.goto(`/admin/users?q=${encodeURIComponent('e2e-p3-block')}`)
  await expect(page.locator('tbody tr')).toHaveCount(1)
  const target = row(page, P3_USER_BLOCK.email)
  await expect(target.locator('select[name="newRole"]')).toHaveCount(0)
  await expect(target.getByRole('button', { name: 'Удалить', exact: true })).toHaveCount(0)

  await target.getByRole('button', { name: 'Заблокировать', exact: true }).click()
  await new ConfirmDialog(page, 'Заблокировать пользователя?').button('Заблокировать').click()

  await expect(target.getByText('Заблокирован', { exact: true })).toBeVisible()
  await expect.poll(async () => (await userState(db, P3_USER_BLOCK.id)).blockedAt).not.toBeNull()
  expect((await userState(db, P3_USER_BLOCK.id)).sessionVersion).toBe(1)
  await page.goto('/admin/users?tab=blocked')
  await expect(row(page, P3_USER_BLOCK.email)).toBeVisible()

  await userPage.goto('/profile')
  await expect(userPage).toHaveURL((url) => url.pathname === '/login' && url.searchParams.get('returnUrl') === '/profile')

  await page.goto(`/admin/users?q=${encodeURIComponent('e2e-p3-block')}`)
  await row(page, P3_USER_BLOCK.email).getByRole('button', { name: 'Разблокировать', exact: true }).click()
  await new ConfirmDialog(page, 'Разблокировать пользователя?').button('Разблокировать').click()
  await expect.poll(async () => (await userState(db, P3_USER_BLOCK.id)).blockedAt).toBeNull()

  await userPage.goto('/profile')
  await expect(userPage).toHaveURL((url) => url.pathname === '/login')
  await userContext.close()
})

test('an ADMIN cannot block himself or a SUPERADMIN', async ({ page }) => {
  await page.goto(`/admin/users?q=${encodeURIComponent(E2E_ADMIN.email)}`)
  await expect(row(page, E2E_ADMIN.email)).toBeVisible()
  await expect(row(page, E2E_ADMIN.email).getByRole('button', { name: 'Заблокировать', exact: true })).toHaveCount(0)

  await page.goto('/admin/users?tab=SUPERADMIN')
  await expect(page.locator('tbody tr').first()).toBeVisible()
  await expect(page.locator('tbody').getByRole('button', { name: 'Заблокировать', exact: true })).toHaveCount(0)
})
