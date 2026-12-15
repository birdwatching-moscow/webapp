import { test, expect } from '../../fixtures'
import { AdminWalkForm } from '../../pages/AdminWalkForm'
import { ConfirmDialog } from '../../pages/ConfirmDialog'
import { P3_SOLD_WALK } from '../../fixtures/seedData'
import { insertWalk, restoreP3SoldWalk, walkById } from '../../support/adminDb'

// e2e-p3 SC3: editing an ACTIVE walk changes the public page; required fields and sold tickets are
// enforced; leaving with unsaved changes asks first.

test.beforeEach(async ({ db }) => {
  await restoreP3SoldWalk(db, P3_SOLD_WALK)
})

test('edits show on the public page under the same address', async ({ page, p3, db, guestView }) => {
  const oldTitle = p3.name('Edit')
  const newTitle = p3.name('Edited')
  const { id, slug } = await insertWalk(db, { title: oldTitle, status: 'ACTIVE', complete: true })
  const form = new AdminWalkForm(page)
  await form.goto(id)

  await form.title.fill(newTitle)
  await form.field('Описание').fill(`Новое описание ${p3.tag}`)
  await form.ticketPrice(0).fill('2000')
  await form.addTicketTypeButton.click()
  await form.ticketName(1).fill('Детский')
  await form.ticketPrice(1).fill('500')
  await form.ticketQuantity(1).fill('5')
  await form.saveButton.click()
  await expect(page).toHaveURL((url) => url.pathname === '/admin/walks')

  const res = await guestView.goto(`/walks/${slug}`)
  expect(res?.status()).toBe(200)
  await expect(guestView.getByRole('heading', { level: 1 })).toHaveText(newTitle)
  await expect(guestView.getByText(`Новое описание ${p3.tag}`)).toBeVisible()
  await expect(guestView.getByTestId('ticket-row').filter({ hasText: 'Взрослый' })).toContainText(/2\s000\s₽/)
  await expect(guestView.getByTestId('ticket-row').filter({ hasText: 'Детский' })).toContainText(/500\s₽/)
  await expect(guestView.getByText(oldTitle, { exact: true })).toHaveCount(0)
})

test('an ACTIVE walk cannot be saved with a required field empty', async ({ page, p3, db }) => {
  const { id } = await insertWalk(db, { title: p3.name('Required'), status: 'ACTIVE', complete: true })
  const before = await walkById(db, id)
  const form = new AdminWalkForm(page)
  await form.goto(id)

  await form.field('Подзаголовок').fill('')
  await form.saveButton.click()

  await expect(form.message('Не заполнены обязательные поля: Подзаголовок')).toBeVisible()
  expect((await walkById(db, id))!.subtitle).toBe(before!.subtitle)
})

test('the quantity cannot go below the tickets already sold', async ({ page, db }) => {
  const form = new AdminWalkForm(page)
  await form.goto(P3_SOLD_WALK.id)

  await form.ticketQuantity(0).fill('0')

  await expect(form.message('Продано билетов: 1')).toBeVisible()
  await expect(form.message('Мест всего (0) меньше, чем уже продано билетов (1)')).toBeVisible()
  if (await form.saveButton.isEnabled()) await form.saveButton.click()
  await expect.poll(async () => (await walkById(db, P3_SOLD_WALK.id))!.capacity).toBe(P3_SOLD_WALK.capacity)
})

test('leaving with unsaved changes asks first, and leaving discards them', async ({ page, p3, db }) => {
  const title = p3.name('Leave')
  const { id } = await insertWalk(db, { title, status: 'ACTIVE', complete: true })
  const form = new AdminWalkForm(page)
  await form.goto(id)

  await form.title.fill(p3.name('Unsaved'))
  await form.backButton.click()
  const dialog = new ConfirmDialog(page, 'Несохранённые изменения')
  await expect(dialog.root).toBeVisible()
  await dialog.button('Уйти без сохранения').click()

  await expect(page).toHaveURL((url) => url.pathname === '/admin/walks')
  expect((await walkById(db, id))!.title).toBe(title)
})
