import { test, expect } from '../../fixtures'
import { AdminExpeditionForm } from '../../pages/AdminExpeditionForm'
import { EXPEDITION_CONTENT, expeditionChildren, insertExpedition } from '../../support/adminDb'

// e2e-p3c SC5: the programme. One day per calendar day; an optional «День 0»; drag to reorder.

const saveAndWait = async (form: AdminExpeditionForm, page: import('@playwright/test').Page) => {
  await form.saveButton.click()
  await expect(page).toHaveURL((url) => url.pathname === '/admin/expeditions')
}

test('a day is edited, and the public programme follows', async ({ page, p3, db, guestView }) => {
  const { id, slug } = await insertExpedition(db, { title: p3.name('Days exp'), status: 'ACTIVE', complete: true })
  const form = new AdminExpeditionForm(page)
  await form.goto(id)

  await expect(form.programmeTab).toHaveText(/Программа \(3\)/)
  await form.programmeTab.click()
  for (const n of [1, 2, 3]) await expect(form.day(n), `День ${n}`).toBeVisible()

  const newTitle = `Новый день два ${p3.tag}`
  await form.dayTitle(2).fill(newTitle)
  await saveAndWait(form, page)

  expect((await expeditionChildren(db, id)).days.find((d) => d.dayNumber === 2)?.title).toBe(newTitle)
  // The programme shows one day at a time: open the second tab
  await guestView.goto(`/expeditions/${slug}`)
  await guestView.getByRole('tab').nth(1).click()
  await expect(guestView.getByRole('tabpanel')).toContainText(newTitle)
  await expect(guestView.getByText(EXPEDITION_CONTENT.dayTitle(2), { exact: true })).toHaveCount(0)
})

test('«День 0» must be filled on an active expedition, and can be removed', async ({ page, p3, db }) => {
  const { id } = await insertExpedition(db, { title: p3.name('Day0 exp'), status: 'ACTIVE', complete: true })
  const form = new AdminExpeditionForm(page)
  await form.goto(id)
  await form.programmeTab.click()

  await form.addDayZeroButton.click()
  await expect(form.day(0)).toBeVisible()
  await form.saveButton.click()
  await expect(form.message(/Не заполнены обязательные поля/)).toBeVisible()
  expect((await expeditionChildren(db, id)).days.map((d) => d.dayNumber)).toEqual([1, 2, 3])

  await form.dayTitle(0).fill(`День ноль ${p3.tag}`)
  await form.dayDescription(0).fill('Встреча в аэропорту.')
  await form.dayPhotoUrl(0).fill('/images/parks/gbs.jpg')
  await form.dayPhotoCredit(0).fill('Фото: E2E')
  await saveAndWait(form, page)
  expect((await expeditionChildren(db, id)).days.map((d) => d.dayNumber)).toEqual([0, 1, 2, 3])

  await form.goto(id)
  await form.programmeTab.click()
  await form.day(0).getByRole('button', { name: 'Удалить день' }).click()
  await saveAndWait(form, page)
  expect((await expeditionChildren(db, id)).days.map((d) => d.dayNumber)).toEqual([1, 2, 3])
})

test('dragging a day renumbers the programme', async ({ page, p3, db }) => {
  const { id } = await insertExpedition(db, { title: p3.name('Drag exp'), status: 'ACTIVE', complete: true })
  const form = new AdminExpeditionForm(page)
  await form.goto(id)
  await form.programmeTab.click()

  await form.dragDay(3, 1)
  await expect(form.dayTitle(1)).toHaveValue(EXPEDITION_CONTENT.dayTitle(3))
  await saveAndWait(form, page)

  const days = (await expeditionChildren(db, id)).days
  expect(days.map((d) => d.dayNumber)).toEqual([1, 2, 3])
  expect(days[0].title).toBe(EXPEDITION_CONTENT.dayTitle(3))
})

// syncDaysToDates keeps one day per calendar day (plus day 0): days past the new end are dropped,
// content and all, without a confirm (e2e-p3c Finding 6; the app is left as is, Decision 5).
test('moving the end date earlier leaves fewer days', async ({ page, p3, db }) => {
  const { id } = await insertExpedition(db, { title: p3.name('Shorter exp'), status: 'ACTIVE', complete: true })
  const form = new AdminExpeditionForm(page)
  await form.goto(id)

  await form.field('Окончание').fill('2099-12-21')
  await saveAndWait(form, page)

  expect((await expeditionChildren(db, id)).days.map((d) => d.dayNumber)).toEqual([1, 2])
})
