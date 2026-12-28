import { test, expect } from '../../fixtures'
import type { Page } from '@playwright/test'
import bcrypt from 'bcryptjs'
import { AUTH_ERRORS } from '@/lib/auth-errors'
import { AUTH_LABELS } from '@/lib/auth-labels'
import { E2E_LOGIN_CODE, P4_FIRST_ADMIN, P4_NEW_PASSWORD } from '../../fixtures/seedData'
import { plantLoginCode, type TestDb } from '../../support/db'
import { challengesFor, credentialsOf, restoreAccount } from '../../support/authDb'
import { hasSession } from '../../support/sessionCookie'
import type { LoginPage } from '../../pages/LoginPage'

// e2e-p4-login SC10: the first admin password, and the sign-in limit at the password step (10 per
// minute per IP: a wrong password does not use up the challenge, so the same page can keep guessing).

const SIGN_IN_LIMIT = 10
const ADMIN_SIGN_IN = '/api/auth/callback/admin-2fa'
const SIGN_IN_TOO_MANY = 'Слишком много попыток входа. Попробуйте снова через 1 минуту.'
const ADMIN_PASSWORD = 'E2e-Limit-Admin-Password-0001'
const WRONG_PASSWORD = 'Not-The-Admin-Password-0001'
const OTHER_PASSWORD = 'Another-E2e-Password-0001'

const passCodeStep = async (loginPage: LoginPage, db: TestDb, email: string) => {
  await loginPage.goto('?returnUrl=%2Fadmin%2Fwalks')
  await loginPage.submitEmail(email)
  await expect(loginPage.code.heading).toHaveText('Введите код')
  await plantLoginCode(db, email, E2E_LOGIN_CODE)
  await loginPage.code.enterCode(E2E_LOGIN_CODE)
}

const submitPassword = async (page: Page, loginPage: LoginPage, password: string) => {
  const answer = page.waitForResponse((res) => res.request().method() === 'POST' && new URL(res.url()).pathname === ADMIN_SIGN_IN)
  await loginPage.passwordInput.fill(password)
  await loginPage.passwordSubmit.click()
  await answer
}

test.beforeEach(async ({ db }) => {
  await restoreAccount(db, P4_FIRST_ADMIN)
})

test('a first-login admin creates a password', async ({ page, context, loginPage, db }) => {
  await passCodeStep(loginPage, db, P4_FIRST_ADMIN.email)
  await expect(loginPage.heading).toHaveText(AUTH_LABELS.adminSetPassword.title)

  await loginPage.setPassword(P4_NEW_PASSWORD, OTHER_PASSWORD)
  await expect(page.getByText(AUTH_LABELS.adminSetPassword.mismatch)).toBeVisible()

  await loginPage.setPassword(P4_NEW_PASSWORD)
  await expect(page).toHaveURL((url) => url.pathname === '/admin/walks')
  expect(await hasSession(context)).toBe(true)
  const stored = await credentialsOf(db, P4_FIRST_ADMIN.id)
  expect(bcrypt.compareSync(P4_NEW_PASSWORD, stored.passwordHash!)).toBe(true)
  expect(stored).toMatchObject({ passwordResetRequired: false, sessionVersion: 0 })
})

test('the sign-in limit stops password guessing', async ({ page, context, loginPage, db, ownedAccounts }) => {
  const admin = await ownedAccounts.createUser({ role: 'ADMIN', password: ADMIN_PASSWORD })
  await passCodeStep(loginPage, db, admin.email)
  await expect(loginPage.heading).toHaveText(AUTH_LABELS.adminPassword.title)

  for (let i = 0; i < SIGN_IN_LIMIT; i++) {
    await submitPassword(page, loginPage, WRONG_PASSWORD)
    await expect(loginPage.alerts, `attempt ${i + 1}`).toHaveText([AUTH_ERRORS.wrongCredentials])
  }

  await submitPassword(page, loginPage, ADMIN_PASSWORD)
  await expect(loginPage.alerts).toHaveText([SIGN_IN_TOO_MANY])
  expect(await hasSession(context)).toBe(false)
  const challenges = await challengesFor(db, admin.email)
  expect(challenges).toHaveLength(1)
  expect(challenges[0].usedAt).toBeNull()
})
