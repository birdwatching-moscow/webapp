import { test, expect } from '../../fixtures'
import { AUTH_ERRORS } from '@/lib/auth-errors'
import { activeLoginCodes, plantLoginCode, userExists } from '../../support/db'
import { E2E_LOGIN_CODE } from '../../fixtures/seedData'
import { uniqueEmail } from '../../support/isolation'

// e2e-p1 SC5. Completing a registration is out of scope (it would create a user).

const WRONG_CODE = '0000'

test('/register validates, sends a code, and rejects a wrong one', async ({ page, registerPage, db }) => {
  const email = uniqueEmail('register')
  await registerPage.goto()

  await expect(registerPage.heading).toHaveText('Регистрация')

  let registerCalls = 0
  page.on('request', (req) => {
    if (new URL(req.url()).pathname === '/api/auth/register') registerCalls++
  })

  await registerPage.submitButton.click()
  await expect(registerPage.alerts).toHaveText([AUTH_ERRORS.nameRequired, AUTH_ERRORS.emailRequired])

  await registerPage.submit('E2E Register', 'not-an-email')
  await expect(registerPage.alerts).toHaveText([AUTH_ERRORS.emailInvalid])
  expect(registerCalls).toBe(0)

  await registerPage.submit('E2E Register', email)
  await expect(registerPage.code.heading).toHaveText('Подтвердить почту')
  await expect(registerPage.code.subtitle(`Код подтверждения отправлен на ${email}`)).toBeVisible()
  expect(registerCalls).toBe(1)
  expect(await activeLoginCodes(db, email)).toHaveLength(1)
  expect(await userExists(db, email)).toBe(false)

  // The emailed code is random: plant a known one so WRONG_CODE is certainly wrong
  await plantLoginCode(db, email, E2E_LOGIN_CODE)

  await registerPage.code.enterCode(WRONG_CODE)
  await expect(registerPage.code.error).toHaveText(AUTH_ERRORS.invalidCode)
  for (const digit of await registerPage.code.digits.all()) await expect(digit).toHaveValue('')
  await expect(registerPage.code.resendButton).toBeVisible()
  expect(await userExists(db, email)).toBe(false)
})
