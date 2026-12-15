import { test, expect } from '../../fixtures'
import type { BrowserContext } from '@playwright/test'
import { AUTH_ERRORS } from '@/lib/auth-errors'
import { AUTH_LABELS } from '@/lib/auth-labels'
import { E2E_ADMIN, E2E_ADMIN_RESET, E2E_LOGIN_CODE } from '../../fixtures/seedData'
import { plantLoginCode } from '../../support/db'
import type { LoginPage } from '../../pages/LoginPage'
import type { TestDb } from '../../support/db'

// e2e-p1 SC9, SC10: admins log in with the emailed code and then their password.

const SESSION_COOKIE = 'authjs.session-token'
const WRONG_PASSWORD = 'Not-The-Admin-Password-42'

const hasSession = async (context: BrowserContext) =>
  (await context.cookies()).some((cookie) => cookie.name === SESSION_COOKIE)

/** Email and planted code: ends on the password step. */
const passCodeStep = async (loginPage: LoginPage, db: TestDb, email: string) => {
  await loginPage.submitEmail(email)
  await expect(loginPage.code.heading).toHaveText('Введите код')
  await plantLoginCode(db, email, E2E_LOGIN_CODE)
  await loginPage.code.enterCode(E2E_LOGIN_CODE)
  await expect(loginPage.heading).toHaveText(AUTH_LABELS.adminPassword.title)
}

test('an admin needs the code and the right password', async ({ page, context, loginPage, db }) => {
  await loginPage.goto('?returnUrl=%2Fadmin%2Fwalks')
  await passCodeStep(loginPage, db, E2E_ADMIN.email)

  await loginPage.passwordInput.fill(WRONG_PASSWORD)
  await loginPage.passwordSubmit.click()
  await expect(loginPage.alerts).toHaveText([AUTH_ERRORS.wrongCredentials])
  expect(await hasSession(context)).toBe(false)

  // A wrong password does not use up the code: the right one works without a new code
  await loginPage.passwordInput.fill(E2E_ADMIN.password)
  await loginPage.passwordSubmit.click()

  await expect(page).toHaveURL((url) => url.pathname === '/admin/walks')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Прогулки')
  expect(await hasSession(context)).toBe(true)
})

test('an admin whose password must be reset gets no session', async ({ page, context, loginPage, db }) => {
  await loginPage.goto()
  await passCodeStep(loginPage, db, E2E_ADMIN_RESET.email)

  await loginPage.passwordInput.fill(E2E_ADMIN_RESET.password)
  await loginPage.passwordSubmit.click()

  await expect(loginPage.alerts).toHaveText([AUTH_ERRORS.passwordResetRequired])
  expect(new URL(page.url()).pathname).toBe('/login')
  expect(await hasSession(context)).toBe(false)

  // The reset page sits under a hidden path: reach it through the link, never by typing it
  await loginPage.forgotPasswordLink.click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(AUTH_LABELS.resetRequest.title)
})
