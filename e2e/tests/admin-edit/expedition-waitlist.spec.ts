import { test, expect } from '../../fixtures'
import type { Page } from '@playwright/test'
import { PublicExpedition } from '../../pages/PublicExpedition'
import { ContactFormPage } from '../../pages/ContactFormPage'
import { insertExpedition, requestByEmail } from '../../support/adminDb'
import { uniqueEmail } from '../../support/isolation'

// e2e-p3c SC7, SC8: which request form a visitor gets, and what status the request is stored with.
// The browser decides WAITLIST vs OPEN, so requests go through the real public form, one per test,
// each test from its own IP (the contact limit is 3 per 10 minutes per IP).

test.use({ isolateIp: true })

const WAITLIST_SUCCESS = 'Вы записаны в лист ожидания. Если появятся свободные места — мы с вами свяжемся.'

/** The element the hero «Записаться» link points at must exist on the page (e2e-p3c Finding 1, fixed). */
const expectHeroTargetExists = async (page: Page, visitor: PublicExpedition) => {
  const href = await visitor.heroSignUp.getAttribute('href')
  expect(href).toMatch(/^#[\w-]+$/)
  await expect(page.locator(href!), `${href} exists`).toHaveCount(1)
}

test('with tickets and spots: a request button and modal, and «Записаться» leads to it', async ({ p3, db, guestView }) => {
  const { slug } = await insertExpedition(db, { title: p3.name('Open exp'), status: 'ACTIVE', complete: true })
  const visitor = new PublicExpedition(guestView)
  await visitor.goto(slug)

  await expect(visitor.requestButton).toBeVisible()
  await expect(visitor.soldOutBanner).toHaveCount(0)
  await expect(visitor.waitlistHeading).toHaveCount(0)
  await expect(visitor.heroSignUp).toBeVisible()
  await expectHeroTargetExists(guestView, visitor)

  await visitor.requestButton.click()
  await expect(guestView.getByRole('dialog', { name: 'Оставить заявку' })).toBeVisible()
})

test('with no spots: the waiting list, and no way to sign up', async ({ p3, db, guestView }) => {
  const { slug } = await insertExpedition(db, { title: p3.name('Full exp'), status: 'ACTIVE', complete: true, spots: { total: 8, left: 0 } })
  const visitor = new PublicExpedition(guestView)
  await visitor.goto(slug)

  await expect(visitor.soldOutBanner).toBeVisible()
  await expect(visitor.waitlistHeading).toBeVisible()
  await expect(visitor.requestButton).toHaveCount(0)
  await expect(visitor.heroSignUp).toHaveCount(0)
})

test('with no ticket types: the waiting list, and «Записаться» leads to it', async ({ p3, db, guestView }) => {
  const { slug } = await insertExpedition(db, { title: p3.name('No tickets exp'), status: 'ACTIVE', complete: true, withTickets: false })
  const visitor = new PublicExpedition(guestView)
  await visitor.goto(slug)

  await expect(visitor.waitlistHeading).toBeVisible()
  await expect(visitor.soldOutBanner).toHaveCount(0)
  await expect(visitor.requestButton).toHaveCount(0)
  await expectHeroTargetExists(guestView, visitor)
})

test('a waiting-list request is stored as WAITLIST and shows in the admin', async ({ page, p3, db, guestView }) => {
  const title = p3.name('Waitlist exp')
  const { id, slug } = await insertExpedition(db, { title, status: 'ACTIVE', complete: true, spots: { total: 8, left: 0 } })
  const email = uniqueEmail('p3-waitlist')
  await new PublicExpedition(guestView).goto(slug)

  const section = guestView.locator('#contact')
  const form = new ContactFormPage(section)
  await form.fill({ name: p3.name('Waitlist'), email, message: 'Нас двое.' })
  const response = guestView.waitForResponse((res) => new URL(res.url()).pathname === '/api/requests')
  await form.submitButton.click()
  expect((await response).status()).toBe(201)
  await expect(guestView.getByText(WAITLIST_SUCCESS)).toBeVisible()

  expect(await requestByEmail(db, email)).toMatchObject({ type: 'EXPEDITION', status: 'WAITLIST', expeditionId: id })
  await page.goto(`/admin/requests?q=${encodeURIComponent(email)}`)
  const row = page.getByRole('row').filter({ hasText: email })
  await expect(row).toContainText(title)
  await expect(row.locator('button[aria-haspopup="true"]')).toHaveText(/^Лист ожидания/)
})

test('a request from the modal is stored as OPEN', async ({ page, p3, db, guestView }) => {
  const { id, slug } = await insertExpedition(db, { title: p3.name('Modal exp'), status: 'ACTIVE', complete: true })
  const email = uniqueEmail('p3-modal')
  const visitor = new PublicExpedition(guestView)
  await visitor.goto(slug)
  await visitor.requestButton.click()

  const form = new ContactFormPage(guestView.getByRole('dialog', { name: 'Оставить заявку' }))
  await form.fill({ name: p3.name('Modal'), email, message: 'Хотим поехать.' })
  const response = guestView.waitForResponse((res) => new URL(res.url()).pathname === '/api/requests')
  await form.submitButton.click()
  expect((await response).status()).toBe(201)

  expect(await requestByEmail(db, email)).toMatchObject({ type: 'EXPEDITION', status: 'OPEN', expeditionId: id })
  await page.goto(`/admin/requests?q=${encodeURIComponent(email)}`)
  await expect(page.getByRole('row').filter({ hasText: email }).locator('button[aria-haspopup="true"]')).toHaveText(/^Открыта/)
})

test('an invalid waiting-list form sends nothing', async ({ p3, db, guestView }) => {
  const { slug } = await insertExpedition(db, { title: p3.name('Invalid exp'), status: 'ACTIVE', complete: true, spots: { total: 8, left: 0 } })
  let sent = 0
  guestView.on('request', (req) => { if (new URL(req.url()).pathname === '/api/requests') sent++ })
  await new PublicExpedition(guestView).goto(slug)

  const form = new ContactFormPage(guestView.locator('#contact'))
  await form.email.fill('not-an-email')
  await form.submitButton.click()

  await expect(form.alerts.first()).toBeVisible()
  expect(sent).toBe(0)
})
