import { test, expect } from '../../fixtures'
import { LoginPage } from '../../pages/LoginPage'

// e2e-p1 SC1: also runs on staging after each deploy. Read-only: nothing is submitted, nobody logs in.

test.describe('Auth pages', () => {
  test('the login page renders its email step', async ({ page }) => {
    const login = new LoginPage(page)
    await login.goto()

    await expect(login.heading).toHaveText('Войти')
    await expect(login.emailInput).toBeVisible()
    await expect(login.requestCodeButton).toBeVisible()
  })

  test('a guest opening /profile is sent to the login page', async ({ request, baseURL }) => {
    const res = await request.get('/profile', { maxRedirects: 0 })

    expect(res.status()).toBeGreaterThanOrEqual(300)
    expect(res.status()).toBeLessThan(400)
    const location = new URL(res.headers()['location'], baseURL)
    expect(location.pathname).toBe('/login')
    expect(location.searchParams.get('returnUrl')).toBe('/profile')
  })
})
