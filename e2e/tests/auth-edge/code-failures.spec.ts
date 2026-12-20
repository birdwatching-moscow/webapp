import { test, expect } from '../../fixtures'
import type { Page } from '@playwright/test'
import { AUTH_ERRORS } from '@/lib/auth-errors'
import { AUTH_LABELS } from '@/lib/auth-labels'
import { API_ROUTES } from '@/utils/routes'
import { LOGIN_CODE_MAX_ATTEMPTS } from '@/lib/constants'
import { E2E_LOGIN_CODE } from '../../fixtures/seedData'
import { loginCodeRows, plantExpiredLoginCode, plantLoginCode, userExists, type TestDb } from '../../support/db'
import { challengesFor } from '../../support/authDb'
import { hasSession } from '../../support/sessionCookie'
import type { OtpStep } from '../../pages/OtpStep'

// e2e-p4-login SC4, SC5: expired and exhausted codes. A registered USER gets one message for every
// refused code (by design); a new email and an admin are told why. Throwaway accounts only.

const WRONG_CODE = '0000'
const TOO_MANY_ATTEMPTS = 'Слишком много попыток. Новый код можно отправить через 1 минуту.'
const USER_SIGN_IN = '/api/auth/callback/login-code'

const postTo = (page: Page, path: string) =>
  page.waitForResponse((res) => res.request().method() === 'POST' && new URL(res.url()).pathname === path)

/** Types a code and waits for the answer that checks it: the error text is the same every time. */
const typeAndAwait = async (page: Page, code: OtpStep, value: string, checkedBy: string) => {
  const answer = postTo(page, checkedBy)
  await code.enterCode(value)
  await answer
  await expect(code.digit(0)).toHaveValue('')
}

/** One row, never used; `attempts` only when given (a refused right code may still count as an attempt). */
const expectSingleUnusedCode = async (db: TestDb, email: string, attempts?: number) => {
  const rows = await loginCodeRows(db, email)
  expect(rows).toHaveLength(1)
  expect(rows[0].usedAt).toBeNull()
  if (attempts !== undefined) expect(rows[0].attempts).toBe(attempts)
}

test.describe('an expired code is refused', () => {
  test('registration', async ({ page, context, registerPage, db, ownedAccounts }) => {
    const email = ownedAccounts.email('expired-register')
    await registerPage.goto()
    await registerPage.submit('E2E Expired', email)
    await expect(registerPage.code.heading).toHaveText(AUTH_LABELS.register.confirmTitle)

    await plantExpiredLoginCode(db, email, E2E_LOGIN_CODE)
    await registerPage.code.enterCode(E2E_LOGIN_CODE)

    await expect(registerPage.code.error).toHaveText(AUTH_ERRORS.expiredCode)
    await expect(registerPage.code.resendButton).toBeVisible()
    expect(await userExists(db, email)).toBe(false)
    expect(await hasSession(context)).toBe(false)

    const resent = postTo(page, API_ROUTES.auth.register)
    await registerPage.code.resendButton.click()
    expect((await resent).ok()).toBe(true)
    await plantLoginCode(db, email, E2E_LOGIN_CODE)
    await registerPage.code.enterCode(E2E_LOGIN_CODE)

    await expect(page).toHaveURL((url) => url.pathname === '/profile')
    expect(await userExists(db, email)).toBe(true)
  })

  test('admin', async ({ context, loginPage, db, ownedAccounts }) => {
    const admin = await ownedAccounts.createUser({ role: 'ADMIN', password: 'E2e-Expired-Admin-Password-01' })
    await loginPage.goto()
    await loginPage.submitEmail(admin.email)
    await expect(loginPage.code.heading).toHaveText('Введите код')

    await plantExpiredLoginCode(db, admin.email, E2E_LOGIN_CODE)
    await loginPage.code.enterCode(E2E_LOGIN_CODE)

    await expect(loginPage.code.error).toHaveText(AUTH_ERRORS.expiredCode)
    await expect(loginPage.heading).toHaveText('Введите код')
    expect(await challengesFor(db, admin.email)).toHaveLength(0)
    expect(await hasSession(context)).toBe(false)
  })

  test('registered user', async ({ context, loginPage, db, ownedAccounts }) => {
    const user = await ownedAccounts.createUser({ role: 'USER' })
    await loginPage.goto()
    await loginPage.submitEmail(user.email)
    await expect(loginPage.code.heading).toHaveText('Введите код')

    await plantExpiredLoginCode(db, user.email, E2E_LOGIN_CODE)
    await loginPage.code.enterCode(E2E_LOGIN_CODE)

    await expect(loginPage.code.error).toHaveText(AUTH_ERRORS.invalidCode)
    await expect(loginPage.code.resendButton).toBeVisible()
    expect(await hasSession(context)).toBe(false)
  })
})

test.describe('five wrong codes', () => {
  test('registered user', async ({ page, context, loginPage, db, ownedAccounts }) => {
    const user = await ownedAccounts.createUser({ role: 'USER' })
    await loginPage.goto()
    await loginPage.submitEmail(user.email)
    await expect(loginPage.code.heading).toHaveText('Введите код')
    await plantLoginCode(db, user.email, E2E_LOGIN_CODE)

    for (let i = 0; i < LOGIN_CODE_MAX_ATTEMPTS; i++) await typeAndAwait(page, loginPage.code, WRONG_CODE, USER_SIGN_IN)
    await expectSingleUnusedCode(db, user.email, LOGIN_CODE_MAX_ATTEMPTS)

    // The right code is refused once the row is exhausted, and stays unused
    await typeAndAwait(page, loginPage.code, E2E_LOGIN_CODE, USER_SIGN_IN)
    await expect(loginPage.code.error).toHaveText(AUTH_ERRORS.invalidCode)
    expect(await hasSession(context)).toBe(false)
    await expectSingleUnusedCode(db, user.email)

    const resent = postTo(page, API_ROUTES.auth.requestLoginCode)
    await loginPage.code.resendButton.click()
    expect((await resent).ok()).toBe(true)
    await plantLoginCode(db, user.email, E2E_LOGIN_CODE)
    await loginPage.code.enterCode(E2E_LOGIN_CODE)
    await expect(page).toHaveURL((url) => url.pathname === '/profile')
  })

  test('registration', async ({ page, context, registerPage, db, ownedAccounts }) => {
    const email = ownedAccounts.email('exhausted-register')
    const verify = API_ROUTES.auth.verifyRegistrationCode
    await registerPage.goto()
    await registerPage.submit('E2E Exhausted', email)
    await expect(registerPage.code.heading).toHaveText(AUTH_LABELS.register.confirmTitle)
    await plantLoginCode(db, email, E2E_LOGIN_CODE)

    for (let i = 0; i < LOGIN_CODE_MAX_ATTEMPTS; i++) await typeAndAwait(page, registerPage.code, WRONG_CODE, verify)
    await expectSingleUnusedCode(db, email, LOGIN_CODE_MAX_ATTEMPTS)

    await typeAndAwait(page, registerPage.code, E2E_LOGIN_CODE, verify)
    await expect(registerPage.code.error).toHaveText(TOO_MANY_ATTEMPTS)
    expect(await hasSession(context)).toBe(false)
    expect(await userExists(db, email)).toBe(false)
    await expectSingleUnusedCode(db, email)
  })
})
