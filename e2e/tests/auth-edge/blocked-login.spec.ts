import { test, expect } from '../../fixtures'
import { AUTH_ERRORS } from '@/lib/auth-errors'
import { AUTH_LABELS } from '@/lib/auth-labels'
import { E2E_LOGIN_CODE, P4_BLOCK_ADMIN_CODE, P4_BLOCK_ADMIN_PW, P4_BLOCK_USER } from '../../fixtures/seedData'
import { activeLoginCodes, plantLoginCode } from '../../support/db'
import { blockAccount, challengesFor, credentialsOf, restoreAccount } from '../../support/authDb'
import { hasSession } from '../../support/sessionCookie'

// e2e-p4-login SC6: a blocked account never gets a session, whichever step the block meets.

test.beforeEach(async ({ db }) => {
  for (const row of [P4_BLOCK_USER, P4_BLOCK_ADMIN_CODE, P4_BLOCK_ADMIN_PW]) await restoreAccount(db, row)
})

test('a blocked user', async ({ page, context, loginPage, db }) => {
  await blockAccount(db, P4_BLOCK_USER.id)
  await loginPage.goto()
  await loginPage.submitEmail(P4_BLOCK_USER.email)
  await expect(loginPage.code.heading).toHaveText('Введите код')
  expect(await activeLoginCodes(db, P4_BLOCK_USER.email)).toHaveLength(0) // none was sent

  await plantLoginCode(db, P4_BLOCK_USER.email, E2E_LOGIN_CODE)
  await loginPage.code.enterCode(E2E_LOGIN_CODE)

  await expect(loginPage.code.error).toHaveText(AUTH_ERRORS.accountBlocked)
  expect(new URL(page.url()).pathname).toBe('/login')
  expect(await hasSession(context)).toBe(false)
  expect((await credentialsOf(db, P4_BLOCK_USER.id)).blockedAt).not.toBeNull()
})

test('a blocked admin at the code step', async ({ context, loginPage, db }) => {
  await blockAccount(db, P4_BLOCK_ADMIN_CODE.id)
  await loginPage.goto()
  await loginPage.submitEmail(P4_BLOCK_ADMIN_CODE.email)
  await expect(loginPage.code.heading).toHaveText('Введите код')

  await plantLoginCode(db, P4_BLOCK_ADMIN_CODE.email, E2E_LOGIN_CODE)
  await loginPage.code.enterCode(E2E_LOGIN_CODE)

  await expect(loginPage.code.error).toHaveText(AUTH_ERRORS.invalidCode)
  await expect(loginPage.heading).toHaveText('Введите код')
  expect(await challengesFor(db, P4_BLOCK_ADMIN_CODE.email)).toHaveLength(0)
  expect(await hasSession(context)).toBe(false)
})

test('an admin blocked at the password step', async ({ context, loginPage, db }) => {
  await loginPage.goto()
  await loginPage.submitEmail(P4_BLOCK_ADMIN_PW.email)
  await expect(loginPage.code.heading).toHaveText('Введите код')
  await plantLoginCode(db, P4_BLOCK_ADMIN_PW.email, E2E_LOGIN_CODE)
  await loginPage.code.enterCode(E2E_LOGIN_CODE)
  await expect(loginPage.heading).toHaveText(AUTH_LABELS.adminPassword.title)

  await blockAccount(db, P4_BLOCK_ADMIN_PW.id)
  await loginPage.passwordInput.fill(P4_BLOCK_ADMIN_PW.password)
  await loginPage.passwordSubmit.click()

  await expect(loginPage.alerts).toHaveText([AUTH_ERRORS.accountBlocked])
  expect(await hasSession(context)).toBe(false)
  const challenges = await challengesFor(db, P4_BLOCK_ADMIN_PW.email)
  expect(challenges).toHaveLength(1)
  expect(challenges[0].usedAt).toBeNull()
})
