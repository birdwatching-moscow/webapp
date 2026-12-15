import { test, expect } from '../../fixtures'
import { AdminExpeditionForm } from '../../pages/AdminExpeditionForm'
import { ConfirmDialog } from '../../pages/ConfirmDialog'
import { PublicExpedition } from '../../pages/PublicExpedition'
import { E2E_GUIDE_NAME } from '../../fixtures/seedData'
import { EXPEDITION_CONTENT, expeditionById, expeditionChildren, insertExpedition, insertTeamMember } from '../../support/adminDb'

// e2e-p3c SC3, SC4: editing an ACTIVE expedition changes its public page; required fields, the
// ticket description rule and the guide limit are enforced.

test('edits show on the public page under the same address', async ({ page, p3, db, guestView }) => {
  const oldTitle = p3.name('Edit exp')
  const newTitle = p3.name('Edited exp')
  const { id, slug } = await insertExpedition(db, { title: oldTitle, status: 'ACTIVE', complete: true })
  const form = new AdminExpeditionForm(page)
  await form.goto(id)

  await form.title.fill(newTitle)
  await form.description.fill(`Новое описание ${p3.tag}`)
  await form.aboutText.fill(`Новый текст о поездке ${p3.tag}`)
  await form.included(0).fill(`Новое включено ${p3.tag}`)
  await form.excluded(0).fill(`Новое не входит ${p3.tag}`)
  await form.ticketPrice(0).fill('120000')
  await form.saveButton.click()
  await expect(page).toHaveURL((url) => url.pathname === '/admin/expeditions')

  const visitor = new PublicExpedition(guestView)
  expect((await visitor.goto(slug))?.status()).toBe(200)
  await expect(visitor.heading).toHaveText(newTitle)
  for (const text of [`Новое описание ${p3.tag}`, `Новый текст о поездке ${p3.tag}`, `Новое включено ${p3.tag}`, `Новое не входит ${p3.tag}`]) {
    await expect(guestView.getByText(text).first(), text).toBeAttached()
  }
  await expect(guestView.getByText(/120\s000\s₽/).first()).toBeVisible()
  await expect(guestView.getByText(EXPEDITION_CONTENT.included, { exact: true })).toHaveCount(0)
})

test('a second ticket type needs a description, and a blank price reads «По запросу»', async ({ page, p3, db, guestView }) => {
  const { id, slug } = await insertExpedition(db, { title: p3.name('Tickets exp'), status: 'ACTIVE', complete: true })
  const form = new AdminExpeditionForm(page)
  await form.goto(id)

  await form.addTicketTypeButton.click()
  await form.ticketName(1).fill('Премиум')
  await form.ticketQuantity(1).fill('2')
  await form.saveButton.click()
  await expect(form.message(/Не заполнены обязательные поля: .*Описание для каждого типа билета/)).toBeVisible()
  expect((await expeditionChildren(db, id)).ticketTypes).toHaveLength(1)

  await form.ticketDescription(1).fill('Отдельный номер')
  await form.saveButton.click()
  await expect(page).toHaveURL((url) => url.pathname === '/admin/expeditions')
  expect((await expeditionChildren(db, id)).ticketTypes).toHaveLength(2)

  await guestView.goto(`/expeditions/${slug}`)
  // The price card shows a ticket type by its description
  await expect(guestView.getByText('Отдельный номер')).toBeVisible()
  await expect(guestView.getByText('По запросу')).toBeVisible()
})

test('a required field cannot be cleared, and leaving with changes asks first', async ({ page, p3, db }) => {
  const title = p3.name('Required exp')
  const { id } = await insertExpedition(db, { title, status: 'ACTIVE', complete: true })
  const form = new AdminExpeditionForm(page)
  await form.goto(id)

  await form.description.fill('')
  await form.saveButton.click()
  await expect(form.message(/Не заполнены обязательные поля: Описание/)).toBeVisible()
  expect((await expeditionById(db, id))!.description).toBe(EXPEDITION_CONTENT.description)

  await form.title.fill(p3.name('Unsaved exp'))
  await form.backButton.click()
  await new ConfirmDialog(page, 'Несохранённые изменения').button('Уйти без сохранения').click()
  await expect(page).toHaveURL((url) => url.pathname === '/admin/expeditions')
  expect((await expeditionById(db, id))!.title).toBe(title)
})

test('up to three guides, and the page lists exactly the chosen ones', async ({ page, p3, db, guestView }) => {
  const { id, slug } = await insertExpedition(db, { title: p3.name('Guides exp'), status: 'ACTIVE', complete: true })
  const extra = [p3.name('Guide A'), p3.name('Guide B'), p3.name('Guide C')]
  for (const name of extra) await insertTeamMember(db, name)
  const form = new AdminExpeditionForm(page)
  await form.goto(id)

  await expect(form.guide(E2E_GUIDE_NAME)).toBeChecked()
  await form.guide(extra[0]).check()
  await form.guide(extra[1]).check()
  await expect(form.guide(extra[2])).toBeDisabled()
  await expect(form.message('Максимум 3 гида')).toBeVisible()
  await form.saveButton.click()
  await expect(page).toHaveURL((url) => url.pathname === '/admin/expeditions')

  expect((await expeditionChildren(db, id)).guides.sort()).toEqual([E2E_GUIDE_NAME, extra[0], extra[1]].sort())
  await guestView.goto(`/expeditions/${slug}`)
  for (const name of [E2E_GUIDE_NAME, extra[0], extra[1]]) await expect(guestView.getByText(name, { exact: true }).first(), name).toBeAttached()
  await expect(guestView.getByText(extra[2], { exact: true })).toHaveCount(0)

  await form.goto(id)
  await form.guide(extra[1]).uncheck()
  await form.saveButton.click()
  await expect(page).toHaveURL((url) => url.pathname === '/admin/expeditions')
  await guestView.goto(`/expeditions/${slug}`)
  await expect(guestView.getByText(extra[1], { exact: true })).toHaveCount(0)
})

test('the «Будем искать» gallery stops at three photos', async ({ page, p3, db }) => {
  const { id } = await insertExpedition(db, { title: p3.name('Gallery exp'), status: 'ACTIVE', complete: true })
  const form = new AdminExpeditionForm(page)
  await form.goto(id)

  // The inserted expedition has one photo
  await form.addGalleryPhotoButton.click()
  await form.addGalleryPhotoButton.click()
  await expect(form.addGalleryPhotoButton).toHaveCount(0)
})
