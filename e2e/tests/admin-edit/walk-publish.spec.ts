import { test, expect } from '../../fixtures'
import { AdminWalkForm } from '../../pages/AdminWalkForm'
import { E2E_ADMIN } from '../../fixtures/seedData'
import { insertWalk, walkById } from '../../support/adminDb'

// e2e-p3 SC2: a draft can be published only when every field is filled and saved; then the public
// site shows it.

const COVER = '/images/parks/gbs.jpg'

test('a complete, saved draft is published and appears on the site', async ({ page, p3, db, guestView }) => {
  const title = p3.name('Publish')
  const { id, slug } = await insertWalk(db, { title, status: 'DRAFT', complete: false })
  const form = new AdminWalkForm(page)
  await form.goto(id)

  await expect(form.badge).toHaveText('Черновик')
  await expect(form.publishButton).toBeDisabled()

  const subtitle = `Подзаголовок ${p3.tag}`
  const description = `Описание прогулки ${p3.tag}`
  await form.field('Подзаголовок').fill(subtitle)
  await form.field('Описание').fill(description)
  await form.field('Окончание').fill('2100-01-01T02:00')
  await form.field('Локация').fill('Главный ботанический сад')
  await form.coverUrl.fill(COVER)
  await form.coverCredit.fill('Фото: E2E')
  await form.coverAlt.fill('Кряква на пруду')
  await form.ticketName(0).fill('Взрослый')
  await form.ticketPrice(0).fill('1500')
  await form.ticketQuantity(0).fill('10')
  await form.fillTicketInfo(p3.tag)

  // Everything is filled, but nothing is saved yet
  await expect(form.publishButton).toBeDisabled()
  await form.saveButton.click()
  await expect(page).toHaveURL((url) => url.pathname === '/admin/walks')

  await form.goto(id)
  await expect(form.publishButton).toBeEnabled()
  await form.publishButton.click()

  await expect(form.publishedBanner).toBeVisible()
  await expect(form.badge).toHaveText('Активна')
  const walk = await walkById(db, id)
  expect(walk).toMatchObject({ status: 'ACTIVE', publishedBy: E2E_ADMIN.id })
  expect(walk!.publishedAt).not.toBeNull()

  await guestView.goto('/walks')
  await expect(guestView.locator(`a[href="/walks/${slug}"]`).first()).toBeAttached()
  const res = await guestView.goto(`/walks/${slug}`)
  expect(res?.status()).toBe(200)
  await expect(guestView.getByRole('heading', { level: 1 })).toHaveText(title)
  await expect(guestView.getByText(subtitle)).toBeVisible()
  await expect(guestView.getByText(description)).toBeVisible()
  await expect(guestView.getByTestId('ticket-row').filter({ hasText: 'Взрослый' })).toContainText(/1\s500\s₽/)
  await expect(guestView.locator('#payment').getByRole('button', { name: 'Купить', exact: true })).toBeVisible()
})
