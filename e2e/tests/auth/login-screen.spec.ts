import { test, expect } from '../../fixtures'
import type { Page } from '@playwright/test'
import { AUTH_ERRORS } from '@/lib/auth-errors'
import { E2E_USER } from '../../fixtures/seedData'
import { activeLoginCodes, userExists } from '../../support/db'
import { uniqueEmail } from '../../support/isolation'
import { CheckEmailResponseSchema, RequestLoginCodeResponseSchema } from '../../schemas/api.schemas'

// e2e-p1 SC2–SC4, SC6. Guest; every test has its own IP (isolateIp) and, where it asks for a code,
// an email no other test asks a code for.

const CHECK_EMAIL_LIMIT = 10
const SHA256_HEX = /^[0-9a-f]{64}$/

/** Fails the test if the page calls any /api/auth/* endpoint. */
const forbidAuthApi = async (page: Page) => {
  const calls: string[] = []
  page.on('request', (req) => {
    if (new URL(req.url()).pathname.startsWith('/api/auth/')) calls.push(req.url())
  })
  return () => expect(calls, 'no /api/auth request is sent').toEqual([])
}

const authResponse = (page: Page, path: string) =>
  page.waitForResponse((res) => new URL(res.url()).pathname === path && res.request().method() === 'POST')

test('the email step validates the email without calling the API', async ({ page, loginPage }) => {
  await loginPage.goto()
  const noApiCalls = await forbidAuthApi(page)

  await expect(loginPage.heading).toHaveText('Войти')
  await expect(loginPage.registerLink).toHaveAttribute('href', '/register')

  await loginPage.requestCodeButton.click()
  await expect(loginPage.alerts).toHaveText([AUTH_ERRORS.emailRequired])

  await loginPage.submitEmail('not-an-email')
  await expect(loginPage.alerts).toHaveText([AUTH_ERRORS.emailInvalid])

  noApiCalls()
})

test('a registered email gets a code (stored only as a hash)', async ({ page, loginPage, db }) => {
  await loginPage.goto()

  const checked = authResponse(page, '/api/auth/check-email')
  const requested = authResponse(page, '/api/auth/request-login-code')
  await loginPage.submitEmail(E2E_USER.email)

  expect(CheckEmailResponseSchema.parse(await (await checked).json()).registered).toBe(true)
  const codeResponse = await requested
  expect(codeResponse.status()).toBe(200)
  expect(RequestLoginCodeResponseSchema.parse(await codeResponse.json()).registered).toBe(true)

  await expect(loginPage.code.heading).toHaveText('Введите код')
  await expect(loginPage.code.subtitle(`Если вы зарегистрированы, на ${E2E_USER.email} придёт код`)).toBeVisible()
  await expect(loginPage.code.digits).toHaveCount(4)

  const codes = await activeLoginCodes(db, E2E_USER.email)
  expect(codes).toHaveLength(1)
  expect(codes[0].codeHash).toMatch(SHA256_HEX)

  await loginPage.code.backButton.click()
  await expect(loginPage.heading).toHaveText('Войти')
})

test('an unknown email asks for a name, then sends a code, without creating the user', async ({
  page,
  loginPage,
  db,
}) => {
  const email = uniqueEmail('new')
  await loginPage.goto()

  await loginPage.submitEmail(email)
  await expect(loginPage.heading).toHaveText('Регистрация')

  const noApiCalls = await forbidAuthApi(page)
  await loginPage.requestCodeButton.click()
  await expect(loginPage.alerts).toHaveText([AUTH_ERRORS.nameRequired])
  noApiCalls()

  await loginPage.nameInput.fill('E2E New')
  await loginPage.requestCodeButton.click()

  await expect(loginPage.code.heading).toHaveText('Введите код')
  await expect(loginPage.code.subtitle(`Код подтверждения отправлен на ${email}`)).toBeVisible()
  expect(await userExists(db, email)).toBe(false)
})

test('too many email checks from one address are explained, not hidden', async ({ request, loginPage }) => {
  // Use up this test's own check-email budget through the API
  for (let i = 0; i < CHECK_EMAIL_LIMIT; i++) {
    const res = await request.post('/api/auth/check-email', { data: { email: uniqueEmail('drain') } })
    expect(res.status()).toBe(200)
  }

  await loginPage.goto()
  await loginPage.submitEmail(uniqueEmail('limited'))

  await expect(loginPage.alerts).toHaveText([/^Слишком много попыток\. Новый код можно отправить через \d+ минут[уы]?\.$/])
  await expect(loginPage.heading).toHaveText('Войти')
})
