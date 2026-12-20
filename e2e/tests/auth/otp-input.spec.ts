import { test, expect } from '../../fixtures'
import { API_ROUTES } from '@/utils/routes'
import { LOGIN_CODE_LENGTH } from '@/lib/constants'
import { E2E_LOGIN_CODE } from '../../fixtures/seedData'
import { plantLoginCode } from '../../support/db'
import { hasSession } from '../../support/sessionCookie'

// e2e-p4-webkit SC8: the code boxes ask a phone for a numeric one-time code, and a code delivered all at
// once into the first box (as iOS autofill does) fills the four boxes and logs in. Runs in Chromium
// (auth) and on an iPhone (iphone-auth). Each test uses its own throwaway account: one code request.

test('the code boxes ask for a numeric one-time code', async ({ loginPage, ownedAccounts }) => {
  const user = await ownedAccounts.createUser({ role: 'USER' })
  await loginPage.goto()
  await loginPage.submitEmail(user.email)
  await expect(loginPage.code.heading).toHaveText('Введите код')

  await expect(loginPage.code.digits).toHaveCount(LOGIN_CODE_LENGTH)
  for (let i = 0; i < LOGIN_CODE_LENGTH; i++) {
    const box = loginPage.code.digit(i)
    await expect(box, `box ${i + 1}`).toHaveAttribute('inputmode', 'numeric')
    await expect(box, `box ${i + 1}`).toHaveAttribute('pattern', '[0-9]*')
    await expect(box, `box ${i + 1}`).toHaveAttribute('autocomplete', i === 0 ? 'one-time-code' : 'off')
  }
})

test('a whole code in the first box (autofill) fills the four boxes and logs in', async ({ page, context, loginPage, db, ownedAccounts }) => {
  const user = await ownedAccounts.createUser({ role: 'USER' })
  await loginPage.goto()
  await loginPage.submitEmail(user.email)
  await expect(loginPage.code.heading).toHaveText('Введите код')
  await plantLoginCode(db, user.email, E2E_LOGIN_CODE)

  // Hold the check until the boxes have been read: a full code submits at once
  let release: () => void = () => {}
  const held = new Promise<void>((resolve) => { release = resolve })
  await page.route(`**${API_ROUTES.auth.verifyLoginCode}`, async (route) => {
    await held
    await route.continue()
  })

  await loginPage.code.digit(0).fill(E2E_LOGIN_CODE)
  for (const [i, digit] of [...E2E_LOGIN_CODE].entries()) {
    await expect(loginPage.code.digit(i), `box ${i + 1}`).toHaveValue(digit)
  }
  release()

  await expect(page).toHaveURL((url) => url.pathname === '/profile')
  expect(await hasSession(context)).toBe(true)
})
