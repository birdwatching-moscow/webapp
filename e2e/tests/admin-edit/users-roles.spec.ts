import { test, expect } from '../../fixtures'
import type { Page } from '@playwright/test'
import { E2E_SUPERADMIN, P3_USER_ROLE } from '../../fixtures/seedData'
import { SUPERADMIN_STATE } from '../../support/authStates'
import { restoreUser, roleChanges, userState } from '../../support/adminDb'

// e2e-p3 SC11: a SUPERADMIN changes a role, confirmed in a modal; each change is logged once.

test.use({ storageState: SUPERADMIN_STATE })

test.beforeEach(async ({ db }) => {
  await restoreUser(db, P3_USER_ROLE)
})

const row = (page: Page, email: string) => page.getByRole('row').filter({ hasText: email })

test('a SUPERADMIN changes a role, and the change is logged once', async ({ page, db }) => {
  await page.goto(`/admin/users?q=${encodeURIComponent('e2e-p3-role')}`)
  const target = row(page, P3_USER_ROLE.email)
  const select = target.locator('select[name="newRole"]')
  await expect(select).toHaveValue('USER')
  await expect(target.getByRole('button', { name: 'Удалить', exact: true })).toBeVisible()

  // «Назад» undoes the choice and writes nothing
  await select.selectOption('ADMIN')
  const dialog = page.getByRole('dialog', { name: 'Изменить роль?' })
  await dialog.getByRole('button', { name: 'Назад', exact: true }).click()
  await expect(select).toHaveValue('USER')
  expect(await roleChanges(db, P3_USER_ROLE.id)).toEqual([])

  await select.selectOption('ADMIN')
  await dialog.getByRole('button', { name: 'Изменить', exact: true }).click()

  await expect.poll(async () => (await userState(db, P3_USER_ROLE.id)).role).toBe('ADMIN')
  await expect(row(page, P3_USER_ROLE.email)).toContainText('ADMIN')
  expect(await roleChanges(db, P3_USER_ROLE.id)).toEqual([
    { fromRole: 'USER', toRole: 'ADMIN', changedByUserId: E2E_SUPERADMIN.id },
  ])
})

test("a SUPERADMIN gets no controls on its own row", async ({ page }) => {
  await page.goto(`/admin/users?tab=SUPERADMIN`)
  const own = row(page, E2E_SUPERADMIN.email)
  await expect(own).toBeVisible()
  await expect(own.locator('select[name="newRole"]')).toHaveCount(0)
  await expect(own.getByRole('button')).toHaveCount(0)
})
