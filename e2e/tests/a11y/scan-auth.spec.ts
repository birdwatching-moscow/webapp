import { test, expect } from '../../fixtures'
import { LoginPage } from '../../pages/LoginPage'
import { RegisterPage } from '../../pages/RegisterPage'
import { uniqueEmail } from '../../support/isolation'
import { A11Y_BASELINE } from '../../support/a11yBaseline'
import { expectNoA11yViolations } from '../../support/a11y'

// e2e-p4-a11y SC4: auth pages are clean under axe WCAG 2.1 AA. Guest, one code request per step.
// isolateIp is set at the project level so each test gets its own IP budget.

test('/login email step is clean', async ({ page }) => {
  await page.goto('/login')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expectNoA11yViolations(page, 'login', A11Y_BASELINE)
})

test('/login with a visible email error is clean', async ({ page }) => {
  const login = new LoginPage(page)
  await login.goto()
  await login.emailInput.fill('not-an-email')
  await login.requestCodeButton.click()
  await login.alerts.first().waitFor()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expectNoA11yViolations(page, 'login:invalid-email', A11Y_BASELINE)
})

test('/login code step is clean', async ({ page }) => {
  const login = new LoginPage(page)
  await login.goto()
  await login.submitEmail(uniqueEmail('a11y-login'))
  await expect(login.code.heading).toBeVisible()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expectNoA11yViolations(page, 'login:code-step', A11Y_BASELINE)
})

test('/register name and email step is clean', async ({ page }) => {
  await page.goto('/register')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expectNoA11yViolations(page, 'register', A11Y_BASELINE)
})

test('/register code step is clean', async ({ page }) => {
  const reg = new RegisterPage(page)
  await reg.goto()
  await reg.submit('E2E A11y', uniqueEmail('a11y-reg'))
  await expect(reg.code.heading).toBeVisible()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expectNoA11yViolations(page, 'register:code-step', A11Y_BASELINE)
})
