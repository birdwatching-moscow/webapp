import { test, expect } from '../../fixtures'
import type { Page } from '@playwright/test'
import { AUTH_ERRORS } from '@/lib/auth-errors'
import { CONTACT_FORM_LABELS } from '@/lib/contact-form-labels'
import { TYPE_CONFIG } from '@/components/ContactModal/ContactForm'
import { ContactFormPage } from '../../pages/ContactFormPage'
import { RequestCreatedSchema } from '../../schemas/api.schemas'
import { requestCount } from '../../support/db'
import { uniqueEmail } from '../../support/isolation'

// e2e-p1 SC15–SC18. Guest; every test has its own IP, so the contact limit (3 per 10 minutes per IP)
// starts empty, and its own email.

const CONTACT_LIMIT = 3
const MAX_NAME = 50
const REQUESTS = '/api/requests'

const openForm = async (page: Page, path: string, button: string, label: string) => {
  await page.goto(path)
  await page.getByRole('button', { name: button, exact: true }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Оставить заявку' })
  await expect(dialog.getByText(label, { exact: true })).toBeVisible()
  return new ContactFormPage(dialog)
}

const consultationForm = (page: Page) =>
  openForm(page, '/private-consultations', 'Оставить заявку', TYPE_CONFIG.PRIVATE_CONSULTATION.label)

const countRequests = (page: Page) => {
  let count = 0
  page.on('request', (req) => {
    if (new URL(req.url()).pathname === REQUESTS) count++
  })
  return () => count
}

test('validates the form in the browser before sending anything', async ({ page }) => {
  const sent = countRequests(page)
  const form = await consultationForm(page)

  await form.submitButton.click()
  await expect(form.alerts).toHaveText([
    AUTH_ERRORS.nameRequired,
    AUTH_ERRORS.emailRequired,
    CONTACT_FORM_LABELS.messageRequired,
    CONTACT_FORM_LABELS.consentRequired,
  ])

  await form.name.fill('x'.repeat(MAX_NAME + 1))
  await expect(form.alerts.first()).toHaveText(`Максимум ${MAX_NAME} символов`)

  await form.name.fill('E2E Name')
  await form.email.fill('abc')
  await form.submitButton.click()
  await expect(form.alerts.first()).toHaveText(AUTH_ERRORS.emailInvalid)

  expect(sent()).toBe(0)
})

test('a valid request is stored and shows up for the admin', async ({ page, adminView }) => {
  const email = uniqueEmail('consultation')
  const name = `E2E Consultation ${email.slice(4, 12)}`
  const form = await consultationForm(page)
  await form.fill({ name, email, message: 'Нужна консультация по наблюдению за птицами.' })

  const response = page.waitForResponse((res) => new URL(res.url()).pathname === REQUESTS)
  await form.submitButton.click()
  const res = await response
  expect(res.status()).toBe(201)
  expect(RequestCreatedSchema.safeParse(await res.json()).success, 'Response does not match schema').toBe(true)

  await expect(form.submittedTitle).toBeVisible()
  await expect(form.scope.getByText(TYPE_CONFIG.PRIVATE_CONSULTATION.successText)).toBeVisible()

  await adminView.goto(`/admin/requests?q=${encodeURIComponent(email)}`)
  await expect(adminView.getByText(email, { exact: true }).first()).toBeVisible()
  await expect(adminView.getByText(name, { exact: true }).first()).toBeVisible()
})

test('a server error keeps the form and says so', async ({ page }) => {
  await page.route(`**${REQUESTS}`, (route) => route.fulfill({ status: 500, json: { error: 'Internal server error' } }))
  const form = await consultationForm(page)
  await form.fill({ name: 'E2E Error', email: uniqueEmail('error'), message: 'Проверка ошибки.' })

  await form.submitButton.click()

  await expect(form.alerts).toHaveText([CONTACT_FORM_LABELS.serverError])
  await expect(form.submitButton).toBeVisible()
})

test('the contact limit is explained, and nothing is stored', async ({ page, request, db }) => {
  // Use up this test's own budget with honeypot posts (they count, but store nothing)
  for (let i = 0; i < CONTACT_LIMIT; i++) {
    const res = await request.post(REQUESTS, {
      data: { type: 'CERTIFICATE', name: 'Bot', email: uniqueEmail('bot'), message: 'x', _hp: 'filled' },
    })
    expect(res.status()).toBe(201)
  }

  const email = uniqueEmail('limited')
  const form = await consultationForm(page)
  await form.fill({ name: 'E2E Limited', email, message: 'Проверка лимита.' })
  await form.submitButton.click()

  await expect(form.rateLimitTitle).toBeVisible()
  await expect(form.scope.getByText(/через \d+ минут[уы]?\.$/)).toBeVisible()
  expect(await requestCount(db, email)).toBe(0)
})

test.describe('each page opens its own form', () => {
  const ENTRY_POINTS = [
    { path: '/private-lectures', button: 'Оставить заявку', label: TYPE_CONFIG.PRIVATE_LECTURE.label },
    { path: '/private-parks', button: 'Оставить заявку', label: TYPE_CONFIG.PRIVATE_WALK.label },
    { path: '/certificates', button: 'Написать', label: TYPE_CONFIG.CERTIFICATE.label },
  ]

  for (const { path, button, label } of ENTRY_POINTS) {
    test(`${path} «${button}» opens «${label}»`, async ({ page }) => {
      const sent = countRequests(page)
      const form = await openForm(page, path, button, label)

      await expect(form.submitButton).toBeVisible()
      expect(sent()).toBe(0)
    })
  }
})
