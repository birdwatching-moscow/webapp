import { test, expect } from '../../fixtures'
import type { Page } from '@playwright/test'
import { ConfirmDialog } from '../../pages/ConfirmDialog'
import { P3_GUIDE } from '../../fixtures/seedData'
import { teamMemberByName } from '../../support/adminDb'

// e2e-p3 SC7: team members made in the admin show on /about at once; a guide of an active walk
// cannot be deleted.

// The photo field is type="url": the browser refuses a relative path, and an upload always returns an
// absolute URL. placeholder.example.com is allowed for test data in next.config.ts (the image never loads).
const PHOTO = 'https://placeholder.example.com/e2e-team.jpg'

const fillRequired = async (page: Page, { name, photo }: { name: string; photo?: string }) => {
  await page.locator('#name').fill(name)
  if (photo) await page.getByPlaceholder('https://...').fill(photo)
  await page.locator('#education').fill('Биолог, МГУ')
  await page.locator('#achievements').fill('Провёл 100 прогулок')
  await page.locator('input[name="profileLink"]').fill('https://t.me/e2e_p3')
}

test('a member is validated, created, renamed and deleted, and /about follows', async ({ page, p3, db, guestView }) => {
  await page.goto('/admin/team/new')
  await fillRequired(page, { name: '   ' })
  await page.getByRole('button', { name: 'Создать', exact: true }).click()
  await expect(page.getByText('Укажите имя')).toBeVisible()

  const name = p3.name('Member')
  await fillRequired(page, { name })
  await page.getByRole('button', { name: 'Создать', exact: true }).click()
  await expect(page.getByText('Загрузите фото')).toBeVisible()

  await fillRequired(page, { name, photo: PHOTO })
  await page.getByRole('button', { name: 'Создать', exact: true }).click()
  await expect(page).toHaveURL((url) => url.pathname === '/admin/team')
  await expect(page.getByText(name, { exact: true })).toBeVisible()
  await guestView.goto('/about')
  await expect(guestView.getByText(name, { exact: true })).toBeVisible()

  const member = await teamMemberByName(db, name)
  expect(member).not.toBeNull()
  const renamed = p3.name('Renamed')
  await page.goto(`/admin/team/${member!.id}`)
  await page.locator('#name').fill(renamed)
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click()
  await expect.poll(async () => (await teamMemberByName(db, renamed))?.id).toBe(member!.id)
  await guestView.goto('/about')
  await expect(guestView.getByText(renamed, { exact: true })).toBeVisible()
  await expect(guestView.getByText(name, { exact: true })).toHaveCount(0)

  await page.goto(`/admin/team/${member!.id}`)
  await page.getByRole('button', { name: 'Удалить участника' }).click()
  await new ConfirmDialog(page, 'Удалить участника?').button('Удалить').click()
  await expect(page).toHaveURL((url) => url.pathname === '/admin/team')
  await expect(page.getByText(renamed, { exact: true })).toHaveCount(0)
  await guestView.goto('/about')
  await expect(guestView.getByText(renamed, { exact: true })).toHaveCount(0)
  expect(await teamMemberByName(db, renamed)).toBeNull()
})

test('the guide of an active walk cannot be deleted', async ({ page, db }) => {
  await page.goto(`/admin/team/${P3_GUIDE.id}`)
  await page.getByRole('button', { name: 'Удалить участника' }).click()
  await new ConfirmDialog(page, 'Удалить участника?').button('Удалить').click()

  await expect(page.getByText(/^Участник назначен гидом на 1/)).toBeVisible()
  expect(await teamMemberByName(db, P3_GUIDE.name)).not.toBeNull()
})
