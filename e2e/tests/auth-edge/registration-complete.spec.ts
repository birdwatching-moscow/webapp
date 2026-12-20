import { test, expect } from '../../fixtures'
import { AUTH_LABELS } from '@/lib/auth-labels'
import { E2E_LOGIN_CODE } from '../../fixtures/seedData'
import { loginCodeRows, plantLoginCode } from '../../support/db'
import { usersByEmail } from '../../support/authDb'
import { hasSession } from '../../support/sessionCookie'

// e2e-p4-login SC1: a new email finishes its registration and is signed in. The account the app creates
// is deleted by ownedAccounts after the test, also after a failure.

const NAME = 'E2E Registered'

const expectOneNewUser = async (db: Parameters<typeof usersByEmail>[0], email: string) => {
  const users = await usersByEmail(db, email)
  expect(users).toHaveLength(1)
  expect(users[0]).toMatchObject({ role: 'USER', name: NAME, passwordHash: null, blockedAt: null })
  const codes = await loginCodeRows(db, email)
  expect(codes).toHaveLength(1)
  expect(codes[0].usedAt).not.toBeNull()
}

test('creates the account and signs in after /register', async ({ page, context, registerPage, db, ownedAccounts }) => {
  const email = ownedAccounts.email('register')
  await registerPage.goto()
  await registerPage.submit(NAME, email)
  await expect(registerPage.code.heading).toHaveText(AUTH_LABELS.register.confirmTitle)

  await plantLoginCode(db, email, E2E_LOGIN_CODE)
  await registerPage.code.enterCode(E2E_LOGIN_CODE)

  await expect(page).toHaveURL((url) => url.pathname === '/profile')
  expect(await hasSession(context)).toBe(true)
  await expect(page.getByText(email, { exact: true })).toBeVisible()
  await expectOneNewUser(db, email)
})

test('creates the account and signs in after the /login name step', async ({ page, context, loginPage, db, ownedAccounts }) => {
  const email = ownedAccounts.email('login-register')
  await loginPage.goto('?returnUrl=%2Fwalks')
  await loginPage.submitEmail(email)
  await expect(loginPage.heading).toHaveText('Регистрация')
  await loginPage.nameInput.fill(NAME)
  await loginPage.requestCodeButton.click()
  await expect(loginPage.code.heading).toHaveText('Введите код')

  await plantLoginCode(db, email, E2E_LOGIN_CODE)
  await loginPage.code.enterCode(E2E_LOGIN_CODE)

  await expect(page).toHaveURL((url) => url.pathname === '/walks')
  expect(await hasSession(context)).toBe(true)
  await page.goto('/profile')
  await expect(page.getByText(email, { exact: true })).toBeVisible()
  await expectOneNewUser(db, email)
})
