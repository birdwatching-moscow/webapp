import { test, expect } from '../../fixtures'
import { insertRequest, requestStatus } from '../../support/adminDb'
import { uniqueEmail } from '../../support/isolation'

// e2e-p3 SC9: a request's status is changed from the list; a CERTIFICATE has no waiting-list option.

test('the status of a question request is changed and kept', async ({ page, p3, db }) => {
  const email = uniqueEmail('p3-request')
  const id = await insertRequest(db, { type: 'CERTIFICATE', name: p3.name('Request'), email })
  await page.goto(`/admin/requests?q=${encodeURIComponent(email)}`)

  const trigger = page.getByRole('row').filter({ hasText: email }).locator('button[aria-haspopup="true"]')
  // The badge ends with a ▾ dropdown arrow
  await expect(trigger).toHaveText(/^Новая/)
  await trigger.click()

  // The options are menu items in a popover (role=menu)
  for (const label of ['Открыта', 'В работе', 'Закрыта']) {
    await expect(page.getByRole('menuitem', { name: label, exact: true }), label).toBeVisible()
  }
  await expect(page.getByRole('menuitem', { name: 'Лист ожидания', exact: true })).toHaveCount(0)

  await page.getByRole('menuitem', { name: 'В работе', exact: true }).click()
  await expect(trigger).toHaveText(/^В работе/)
  await expect.poll(() => requestStatus(db, id)).toBe('IN_PROGRESS')

  await page.reload()
  await expect(trigger).toHaveText(/^В работе/)

  // Picking the status it already has sends nothing
  let posts = 0
  page.on('request', (req) => { if (req.method() === 'POST') posts++ })
  await trigger.click()
  await page.getByRole('menuitem', { name: 'В работе', exact: true }).click()
  await expect(trigger).toHaveText(/^В работе/)
  expect(posts).toBe(0)
})
