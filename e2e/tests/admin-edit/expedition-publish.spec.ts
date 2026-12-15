import { test, expect } from '../../fixtures'
import { AdminExpeditionForm } from '../../pages/AdminExpeditionForm'
import { PublicExpedition } from '../../pages/PublicExpedition'
import { E2E_ADMIN, E2E_GUIDE_NAME } from '../../fixtures/seedData'
import { EXPEDITION_CONTENT, expeditionById, insertExpedition } from '../../support/adminDb'

// e2e-p3c SC2: a draft is published only when everything is filled and saved; then it is public.

test('a complete, saved draft is published and shows everything on its page', async ({ page, p3, db, guestView }) => {
  const title = p3.name('Publish exp')
  const { id, slug } = await insertExpedition(db, { title, status: 'DRAFT', complete: true, omit: ['excludedItems'] })
  const form = new AdminExpeditionForm(page)
  await form.goto(id)

  await expect(form.badge).toHaveText('Черновик')
  await expect(form.publishButton).toBeDisabled()

  // The list is empty, so it has no input until a row is added
  await form.addButtonIn('Не входит в стоимость').click()
  await form.excluded(0).fill('Авиаперелёт до Махачкалы')
  await expect(form.publishButton).toBeDisabled()
  await form.saveButton.click()
  await expect(page).toHaveURL((url) => url.pathname === '/admin/expeditions')

  await form.goto(id)
  await expect(form.publishButton).toBeEnabled()
  await form.publishButton.click()

  await expect(form.publishedBanner).toBeVisible()
  await expect(form.badge).toHaveText('Активна')
  const expedition = await expeditionById(db, id)
  expect(expedition).toMatchObject({ status: 'ACTIVE', publishedBy: E2E_ADMIN.id })
  expect(expedition!.publishedAt).not.toBeNull()

  const visitor = new PublicExpedition(guestView)
  expect(await visitor.isListed(slug)).toBe(true)
  expect((await visitor.goto(slug))?.status()).toBe(200)
  await expect(visitor.heading).toHaveText(title)
  for (const text of [
    EXPEDITION_CONTENT.description,
    EXPEDITION_CONTENT.aboutTitle,
    EXPEDITION_CONTENT.aboutText,
    EXPEDITION_CONTENT.dayTitle(1),
    E2E_GUIDE_NAME,
    EXPEDITION_CONTENT.checklistTitle,
    EXPEDITION_CONTENT.ticketDescription,
    EXPEDITION_CONTENT.included,
    'Авиаперелёт до Махачкалы',
  ]) {
    await expect(guestView.getByText(text).first(), text).toBeAttached()
  }
  await expect(guestView.getByText(/90\s000\s₽/).first()).toBeVisible()
  await expect(guestView.getByText('8/8', { exact: true })).toBeVisible()
  await expect(visitor.requestButton).toBeVisible()
})
