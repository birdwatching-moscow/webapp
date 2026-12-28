import { test, expect } from '../../fixtures'
import { E2E_EXPEDITION } from '../../fixtures/seedData'
import { ContactFormPage } from '../../pages/ContactFormPage'
import { RequestCreatedSchema } from '../../schemas/api.schemas'
import { uniqueEmail } from '../../support/isolation'

// e2e-p1 SC19: the seeded expedition has no ticket types, so its page shows the waiting-list form.

const WAITLIST_SUCCESS = 'Вы записаны в лист ожидания. Если появятся свободные места — мы с вами свяжемся.'

test('the waiting list takes a request that the admin then sees', async ({ page, adminView }) => {
  const email = uniqueEmail('waitlist')
  await page.goto(`/expeditions/${E2E_EXPEDITION.slug}`)

  const section = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Запишитесь в лист ожидания' }) })
  const form = new ContactFormPage(section)
  await form.fill({ name: 'E2E Waitlist', email, message: 'Нас двое.' })

  const response = page.waitForResponse((res) => new URL(res.url()).pathname === '/api/requests')
  await form.submitButton.click()
  const res = await response
  expect(res.status()).toBe(201)
  expect(RequestCreatedSchema.safeParse(await res.json()).success, 'Response does not match schema').toBe(true)

  // The success message replaces the whole form, heading included, so it is looked up on the page
  await expect(page.getByText(WAITLIST_SUCCESS)).toBeVisible()

  await adminView.goto(`/admin/requests?q=${encodeURIComponent(email)}`)
  await expect(adminView.getByText(email, { exact: true }).first()).toBeVisible()
})
