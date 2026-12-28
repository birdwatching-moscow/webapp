import { test, expect } from '../../fixtures'
import { insertExpedition, insertRequest, requestStatus } from '../../support/adminDb'
import { uniqueEmail } from '../../support/isolation'

// e2e-p3c SC9: an expedition request offers «Лист ожидания» (a CERTIFICATE does not, P3 SC9).

test('an expedition request can be moved in and out of the waiting list', async ({ page, p3, db }) => {
  const { id: expeditionId } = await insertExpedition(db, { title: p3.name('Req exp'), status: 'ACTIVE', complete: true })
  const email = uniqueEmail('p3-exp-request')
  const id = await insertRequest(db, { type: 'EXPEDITION', name: p3.name('Exp request'), email, expeditionId, status: 'WAITLIST' })
  await page.goto(`/admin/requests?q=${encodeURIComponent(email)}`)

  const trigger = page.getByRole('row').filter({ hasText: email }).locator('button[aria-haspopup="true"]')
  await expect(trigger).toHaveText(/^Лист ожидания/)
  await trigger.click()
  for (const label of ['Лист ожидания', 'Открыта', 'В работе', 'Закрыта']) {
    await expect(page.getByRole('menuitem', { name: label, exact: true }), label).toBeVisible()
  }

  await page.getByRole('menuitem', { name: 'В работе', exact: true }).click()
  await expect.poll(() => requestStatus(db, id)).toBe('IN_PROGRESS')
  await page.reload()
  await expect(trigger).toHaveText(/^В работе/)

  await trigger.click()
  await page.getByRole('menuitem', { name: 'Лист ожидания', exact: true }).click()
  await expect.poll(() => requestStatus(db, id)).toBe('WAITLIST')
})
