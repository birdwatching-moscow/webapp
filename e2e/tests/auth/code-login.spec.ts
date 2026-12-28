import { test, expect } from '../../fixtures'
import type { BrowserContext } from '@playwright/test'
import { AUTH_ERRORS } from '@/lib/auth-errors'
import { E2E_LOGIN_CODE, E2E_LOGIN_USER, E2E_USER2 } from '../../fixtures/seedData'
import { plantLoginCode } from '../../support/db'

// e2e-p1 SC7, SC8: a full login through the real UI and API. Mail is not delivered in CI, so after
// the app has stored its own code the test replaces it with a known one (same hash function as the
// app) and types that. Everything else is production code. One code request per email per test.

const WRONG_CODE = '0000'
const SESSION_COOKIE = 'authjs.session-token'

const hasSession = async (context: BrowserContext) =>
  (await context.cookies()).some((cookie) => cookie.name === SESSION_COOKIE)

test('logs in with the emailed code and returns to returnUrl', async ({ page, context, loginPage, db, baseURL }) => {
  await loginPage.goto('?returnUrl=%2Fwalks')
  await loginPage.submitEmail(E2E_LOGIN_USER.email)
  await expect(loginPage.code.heading).toHaveText('Введите код')

  await plantLoginCode(db, E2E_LOGIN_USER.email, E2E_LOGIN_CODE)

  await loginPage.code.enterCode(WRONG_CODE)
  await expect(loginPage.code.error).toHaveText(AUTH_ERRORS.invalidCode)
  expect(new URL(page.url()).pathname).toBe('/login')
  expect(await hasSession(context)).toBe(false)

  await loginPage.code.enterCode(E2E_LOGIN_CODE)

  await expect(page).toHaveURL((url) => url.origin === new URL(baseURL!).origin && url.pathname === '/walks')
  expect(await hasSession(context)).toBe(true)

  await page.goto('/profile')
  await expect(page.getByText(E2E_LOGIN_USER.email, { exact: true })).toBeVisible()
})

test('ignores a returnUrl that points to another site', async ({ page, loginPage, db, baseURL }) => {
  await loginPage.goto('?returnUrl=https%3A%2F%2Fevil.example')
  await loginPage.submitEmail(E2E_USER2.email)
  await expect(loginPage.code.heading).toHaveText('Введите код')

  await plantLoginCode(db, E2E_USER2.email, E2E_LOGIN_CODE)
  await loginPage.code.enterCode(E2E_LOGIN_CODE)

  await expect(page).toHaveURL((url) => url.origin === new URL(baseURL!).origin && url.pathname === '/profile')
})
