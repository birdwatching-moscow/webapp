import { test, expect } from '../../fixtures'
import { AdminExpeditionForm } from '../../pages/AdminExpeditionForm'
import { PublicExpedition } from '../../pages/PublicExpedition'
import { expeditionById, insertExpedition } from '../../support/adminDb'

// e2e-p3c SC6: «Мест всего» follows the ticket quantities; «Мест осталось» is checked against it;
// at 0 the public page switches to the waiting list.

const saveAndWait = async (form: AdminExpeditionForm, page: import('@playwright/test').Page) => {
  await form.saveButton.click()
  await expect(page).toHaveURL((url) => url.pathname === '/admin/expeditions')
}

test('spots left is checked against the total', async ({ page, p3, db }) => {
  const { id } = await insertExpedition(db, { title: p3.name('Spots exp'), status: 'ACTIVE', complete: true })
  const form = new AdminExpeditionForm(page)
  await form.goto(id)

  await expect(form.spotsTotal).toHaveValue('8')
  await form.ticketQuantity(0).fill('12')
  await expect(form.spotsTotal).toHaveValue('12')
  await expect(form.spotsLeft).toHaveValue('8')
  await form.ticketQuantity(0).fill('8')

  await form.spotsLeft.fill('99')
  await expect(page.getByRole('alert').filter({ hasText: 'Не может быть больше, чем мест всего (8)' })).toBeVisible()
  await expect(form.spotsLeft).toHaveAttribute('aria-invalid', 'true')
  await form.saveButton.click()
  await expect(form.message('Мест осталось: не может быть больше, чем мест всего (8)')).toBeVisible()
  expect((await expeditionById(db, id))!.spotsLeft).toBe(8)

  await form.spotsLeft.fill('-1')
  await expect(page.getByRole('alert').filter({ hasText: 'Не может быть меньше 0' })).toBeVisible()
})

test('the public page follows the spots left, down to the waiting list and back', async ({ page, p3, db, guestView }) => {
  const { id, slug } = await insertExpedition(db, { title: p3.name('Spots public'), status: 'ACTIVE', complete: true })
  const form = new AdminExpeditionForm(page)
  const visitor = new PublicExpedition(guestView)

  await form.goto(id)
  await form.spotsLeft.fill('3')
  await saveAndWait(form, page)
  await visitor.goto(slug)
  await expect(guestView.getByText('3/8', { exact: true })).toBeVisible()
  await expect(visitor.requestButton).toBeVisible()

  await form.goto(id)
  await form.spotsLeft.fill('0')
  await saveAndWait(form, page)
  await visitor.goto(slug)
  await expect(visitor.soldOutBanner).toBeVisible()
  await expect(visitor.waitlistHeading).toBeVisible()
  await expect(visitor.requestButton).toHaveCount(0)

  await form.goto(id)
  await form.spotsLeft.fill('3')
  await saveAndWait(form, page)
  await visitor.goto(slug)
  await expect(visitor.requestButton).toBeVisible()
})
