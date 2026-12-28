import { test, expect } from '../../fixtures'
import bcrypt from 'bcryptjs'
import { AUTH_ERRORS } from '@/lib/auth-errors'
import { AUTH_LABELS } from '@/lib/auth-labels'
import { API_ROUTES, ROUTES } from '@/utils/routes'
import { PASSWORD_RESET_TOKEN_TTL_MS } from '@/lib/constants'
import { E2E_LOGIN_CODE, E2E_USER, P4_NEW_PASSWORD, P4_RESET_ADMIN, P4_RESET_ADMIN_LOGIN } from '../../fixtures/seedData'
import { plantLoginCode } from '../../support/db'
import { credentialsOf, newResetToken, plantResetToken, resetTokensFor, restoreAccount } from '../../support/authDb'
import { hasSession, mintSessionCookie } from '../../support/sessionCookie'
import { ResetPasswordPage } from '../../pages/ResetPasswordPage'

// e2e-p4-login SC7–SC9: the admin password reset, from «Забыли пароль?» to a consumed link. Mail is not
// delivered, so a link is opened with a raw token the test planted, as the mailed link would carry.
// The hidden path comes from ROUTES only; the request page is reached through the link.

const ONE_MINUTE_MS = 60_000
const CYRILLIC_PASSWORD = 'Пароль-для-проверки-01'
const SHORT_PASSWORD = 'abcdefghijklmno' // one below PASSWORD_MIN_LENGTH
const OTHER_PASSWORD = 'Another-E2e-Password-0001'
const HOUR_AGO = () => new Date(Date.now() - PASSWORD_RESET_TOKEN_TTL_MS)

test.beforeEach(async ({ db }) => {
  await restoreAccount(db, P4_RESET_ADMIN)
  await restoreAccount(db, P4_RESET_ADMIN_LOGIN)
})

test('requests a reset link through «Забыли пароль?»', async ({ page, loginPage, resetRequestPage, db }) => {
  await loginPage.goto()
  await loginPage.submitEmail(P4_RESET_ADMIN.email)
  await expect(loginPage.code.heading).toHaveText('Введите код')
  await plantLoginCode(db, P4_RESET_ADMIN.email, E2E_LOGIN_CODE)
  await loginPage.code.enterCode(E2E_LOGIN_CODE)
  await expect(loginPage.heading).toHaveText(AUTH_LABELS.adminPassword.title)

  await loginPage.forgotPasswordLink.click()
  await expect(page).toHaveURL((url) => url.pathname === ROUTES.resetPassword)
  await expect(resetRequestPage.heading).toHaveText(AUTH_LABELS.resetRequest.title)

  await resetRequestPage.submit(P4_RESET_ADMIN.email)
  await resetRequestPage.expectSuccess()
  const [first, ...rest] = await resetTokensFor(db, P4_RESET_ADMIN.id)
  expect(rest).toHaveLength(0)
  expect(first.usedAt).toBeNull()
  expect(first.tokenHash).toMatch(/^[0-9a-f]{64}$/)
  expect(Math.abs(first.expiresAt.getTime() - (Date.now() + PASSWORD_RESET_TOKEN_TTL_MS))).toBeLessThan(ONE_MINUTE_MS)

  // A second request replaces the unused link
  await page.reload()
  await resetRequestPage.submit(P4_RESET_ADMIN.email)
  await resetRequestPage.expectSuccess()
  const unused = (await resetTokensFor(db, P4_RESET_ADMIN.id)).filter((t) => t.usedAt === null)
  expect(unused).toHaveLength(1)
  expect(unused[0].tokenHash).not.toBe(first.tokenHash)

  // The same answer for an unknown email and for a USER (read only: E2E_USER belongs to other projects)
  for (const email of ['e2e-p4-nobody@example.test', E2E_USER.email]) {
    await page.reload()
    await resetRequestPage.submit(email)
    await resetRequestPage.expectSuccess()
  }
  expect(await resetTokensFor(db, E2E_USER.id)).toHaveLength(0)
})

test('the reset form enforces the password rules', async ({ page, resetPasswordPage, db }) => {
  const token = newResetToken()
  await plantResetToken(db, P4_RESET_ADMIN.id, token)
  const before = await credentialsOf(db, P4_RESET_ADMIN.id)
  let resetCalls = 0
  page.on('request', (req) => {
    if (new URL(req.url()).pathname === API_ROUTES.auth.resetPassword) resetCalls++
  })
  await resetPasswordPage.goto(token)
  await expect(resetPasswordPage.heading).toHaveText(AUTH_LABELS.resetConfirm.title)

  await resetPasswordPage.submit(CYRILLIC_PASSWORD)
  await expect(page.getByText(AUTH_LABELS.adminSetPassword.latinOnly)).toBeVisible()
  await resetPasswordPage.submit(SHORT_PASSWORD)
  await expect(page.getByText(AUTH_LABELS.adminSetPassword.tooShort)).toBeVisible()
  await resetPasswordPage.submit(P4_NEW_PASSWORD, OTHER_PASSWORD)
  await expect(page.getByText(AUTH_LABELS.adminSetPassword.mismatch)).toBeVisible()

  expect(resetCalls).toBe(0)
  expect((await resetTokensFor(db, P4_RESET_ADMIN.id))[0].usedAt).toBeNull()
  expect((await credentialsOf(db, P4_RESET_ADMIN.id)).passwordHash).toBe(before.passwordHash)
})

test('resetting signs in, revokes old sessions and consumes the link', async ({ page, context, browser, baseURL, httpCredentials, resetPasswordPage, db }) => {
  const oldContext = await browser.newContext({ baseURL, httpCredentials })
  await oldContext.addCookies([
    await mintSessionCookie({ user: P4_RESET_ADMIN, sessionVersion: 0, baseURL: baseURL!, secret: process.env.AUTH_SECRET! }),
  ])
  const oldPage = await oldContext.newPage()
  await oldPage.goto('/admin/walks')
  await expect(oldPage.getByRole('heading', { level: 1 })).toHaveText('Прогулки')

  const token = newResetToken()
  await plantResetToken(db, P4_RESET_ADMIN.id, token)
  await resetPasswordPage.goto(token)
  await resetPasswordPage.submit(P4_NEW_PASSWORD)

  await expect(page).toHaveURL((url) => url.pathname === '/')
  expect(await hasSession(context)).toBe(true)
  await page.goto('/admin/walks')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Прогулки')

  const after = await credentialsOf(db, P4_RESET_ADMIN.id)
  expect(bcrypt.compareSync(P4_NEW_PASSWORD, after.passwordHash!)).toBe(true)
  expect(bcrypt.compareSync(P4_RESET_ADMIN.password, after.passwordHash!)).toBe(false)
  expect(after).toMatchObject({ passwordResetRequired: false, sessionVersion: 1 })
  expect((await resetTokensFor(db, P4_RESET_ADMIN.id))[0].usedAt).not.toBeNull()

  await oldPage.reload()
  await expect(oldPage).toHaveURL((url) => url.pathname === '/login')
  await oldContext.close()

  await resetPasswordPage.goto(token)
  await resetPasswordPage.submit(P4_NEW_PASSWORD)
  await expect(resetPasswordPage.error).toHaveText(AUTH_ERRORS.resetLinkInvalid)
})

test('after a reset the old password is refused and the new one works', async ({ page, context, loginPage, guestView, db }) => {
  // The reset signs in its own window; the login below starts in a window with no session
  const token = newResetToken()
  await plantResetToken(db, P4_RESET_ADMIN_LOGIN.id, token)
  const resetPage = new ResetPasswordPage(guestView)
  await resetPage.goto(token)
  await resetPage.submit(P4_NEW_PASSWORD)
  await expect(guestView).toHaveURL((url) => url.pathname === '/')

  await loginPage.goto('?returnUrl=%2Fadmin%2Fwalks')
  await loginPage.submitEmail(P4_RESET_ADMIN_LOGIN.email)
  await expect(loginPage.code.heading).toHaveText('Введите код')
  await plantLoginCode(db, P4_RESET_ADMIN_LOGIN.email, E2E_LOGIN_CODE)
  await loginPage.code.enterCode(E2E_LOGIN_CODE)
  await expect(loginPage.heading).toHaveText(AUTH_LABELS.adminPassword.title)

  await loginPage.passwordInput.fill(P4_RESET_ADMIN_LOGIN.password)
  await loginPage.passwordSubmit.click()
  await expect(loginPage.alerts).toHaveText([AUTH_ERRORS.wrongCredentials])
  expect(await hasSession(context)).toBe(false)

  await loginPage.passwordInput.fill(P4_NEW_PASSWORD)
  await loginPage.passwordSubmit.click()
  await expect(page).toHaveURL((url) => url.pathname === '/admin/walks')
  expect(await hasSession(context)).toBe(true)
})

const REFUSED_LINKS = [
  ['expired', (token: string) => ({ token, plant: { expiresAt: HOUR_AGO() } })],
  ['used', (token: string) => ({ token, plant: { usedAt: HOUR_AGO() } })],
  ['unknown', (token: string) => ({ token, plant: null })],
] as const

for (const [name, make] of REFUSED_LINKS) {
  test(`an expired, used or unknown link is refused: ${name}`, async ({ page, context, resetPasswordPage, db }) => {
    const { token, plant } = make(newResetToken())
    if (plant) await plantResetToken(db, P4_RESET_ADMIN.id, token, plant)
    const before = await credentialsOf(db, P4_RESET_ADMIN.id)

    await resetPasswordPage.goto(token)
    await resetPasswordPage.submit(P4_NEW_PASSWORD)

    await expect(resetPasswordPage.error).toHaveText(AUTH_ERRORS.resetLinkInvalid)
    await expect(resetPasswordPage.requestNewLink).toHaveAttribute('href', ROUTES.resetPassword)
    await expect(resetPasswordPage.submitButton).toHaveCount(0)
    expect(await hasSession(context)).toBe(false)
    const after = await credentialsOf(db, P4_RESET_ADMIN.id)
    expect(after.passwordHash).toBe(before.passwordHash)
    expect(after.sessionVersion).toBe(before.sessionVersion)
    expect(new URL(page.url()).pathname).toBe(`${ROUTES.resetPassword}/${token}`)
  })
}
