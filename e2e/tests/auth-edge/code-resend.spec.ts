import { test, expect } from '../../fixtures'
import type { Page } from '@playwright/test'
import { AUTH_ERRORS } from '@/lib/auth-errors'
import { AUTH_LABELS } from '@/lib/auth-labels'
import { API_ROUTES } from '@/utils/routes'
import { LOGIN_CODE_TTL_MS } from '@/lib/constants'
import { hashLoginCode } from '@/lib/login-code'
import { E2E_LOGIN_CODE } from '../../fixtures/seedData'
import { activeLoginCodes, plantLoginCode } from '../../support/db'
import { hasSession } from '../../support/sessionCookie'
import type { LoginPage } from '../../pages/LoginPage'

// e2e-p4-login SC2, SC3: «Отправить код снова» on /login. Every test uses its own throwaway account,
// because a resend is one more request against the per-email budget (3 per minute).

const WRONG_CODE = '0000'
const RESENT_CODE = '5678'
const ONE_SECOND_MS = 1_000
const CODE_TOO_FREQUENT = 'Код уже был отправлен. Запросить новый можно через 1 минуту.'

/** Clicks «Отправить код снова» and waits for the app's answer. */
const resend = async (page: Page, loginPage: LoginPage) => {
  const answer = page.waitForResponse((res) =>
    res.request().method() === 'POST' && new URL(res.url()).pathname === API_ROUTES.auth.requestLoginCode)
  await loginPage.code.resendButton.click()
  return answer
}

/** A planted code, then a wrong one: ends with the resend button offered. */
const rejectOnce = async (loginPage: LoginPage, db: Parameters<typeof plantLoginCode>[0], email: string) => {
  await plantLoginCode(db, email, E2E_LOGIN_CODE)
  await loginPage.code.enterCode(WRONG_CODE)
  await expect(loginPage.code.error).toHaveText(AUTH_ERRORS.invalidCode)
  await expect(loginPage.code.resendButton).toBeVisible()
}

test('offers resend after a wrong code', async ({ loginPage, db, ownedAccounts }) => {
  const user = await ownedAccounts.createUser({ role: 'USER' })
  await loginPage.goto()
  await loginPage.submitEmail(user.email)
  await expect(loginPage.code.heading).toHaveText('Введите код')
  await expect(loginPage.code.resendButton).toHaveCount(0)

  await rejectOnce(loginPage, db, user.email)
})

test('offers resend after the code lifetime', async ({ page, loginPage, ownedAccounts }) => {
  const user = await ownedAccounts.createUser({ role: 'USER' })
  await page.clock.install()
  await loginPage.goto()
  await loginPage.submitEmail(user.email)
  await expect(loginPage.code.heading).toHaveText('Введите код')

  await page.clock.fastForward(LOGIN_CODE_TTL_MS - ONE_SECOND_MS)
  await expect(loginPage.code.resendButton).toHaveCount(0)

  await page.clock.fastForward(2 * ONE_SECOND_MS)
  await expect(loginPage.code.resendButton).toBeVisible()
})

test('a resent code replaces the old one', async ({ page, context, loginPage, db, ownedAccounts }) => {
  const user = await ownedAccounts.createUser({ role: 'USER' })
  await loginPage.goto()
  await loginPage.submitEmail(user.email)
  await expect(loginPage.code.heading).toHaveText('Введите код')
  await rejectOnce(loginPage, db, user.email)

  expect((await resend(page, loginPage)).ok()).toBe(true)
  await expect(loginPage.notice).toHaveText(AUTH_LABELS.loginCode.codeResent)
  await expect(loginPage.code.resendButton).toHaveCount(0)
  for (const digit of await loginPage.code.digits.all()) await expect(digit).toHaveValue('')

  const codes = await activeLoginCodes(db, user.email)
  expect(codes).toHaveLength(1)
  expect(codes[0].codeHash).not.toBe(hashLoginCode(E2E_LOGIN_CODE))

  // The only place the old code is typed unplanted: the new random code equals it once in 10,000
  await loginPage.code.enterCode(E2E_LOGIN_CODE)
  await expect(loginPage.code.error).toHaveText(AUTH_ERRORS.invalidCode)
  expect(await hasSession(context)).toBe(false)

  await plantLoginCode(db, user.email, RESENT_CODE)
  await loginPage.code.enterCode(RESENT_CODE)
  await expect(page).toHaveURL((url) => url.pathname === '/profile')
  expect(await hasSession(context)).toBe(true)
})

test('limits resends per email and keeps the last code valid', async ({ page, context, loginPage, db, ownedAccounts }) => {
  const user = await ownedAccounts.createUser({ role: 'USER' })
  await loginPage.goto()
  await loginPage.submitEmail(user.email) // request 1
  await expect(loginPage.code.heading).toHaveText('Введите код')

  for (let request = 2; request <= 3; request++) {
    await rejectOnce(loginPage, db, user.email)
    expect((await resend(page, loginPage)).ok(), `request ${request}`).toBe(true)
  }

  await rejectOnce(loginPage, db, user.email)
  expect((await resend(page, loginPage)).status()).toBe(429) // request 4
  await expect(loginPage.code.error).toHaveText(CODE_TOO_FREQUENT)
  await expect(loginPage.code.heading).toHaveText('Введите код')

  // The refused resend did not replace the row planted before it
  await loginPage.code.enterCode(E2E_LOGIN_CODE)
  await expect(page).toHaveURL((url) => url.pathname === '/profile')
  expect(await hasSession(context)).toBe(true)
})
