import { test, expect } from '../../fixtures'
import { MISSING_ID } from '../../fixtures/seedData'
import { USER_STATE } from '../../support/authStates'

// e2e-p1 SC11–SC13: middleware redirects. They are asserted by status and Location (no redirect is
// followed), and once in a browser each.

const HTTP_TEMPORARY_REDIRECT = 307

const redirectOf = async (
  request: { get(url: string, options: { maxRedirects: number }): Promise<{ status(): number; headers(): Record<string, string> }> },
  path: string,
  baseURL: string,
) => {
  const res = await request.get(path, { maxRedirects: 0 })
  expect(res.status(), `${path} redirects`).toBe(HTTP_TEMPORARY_REDIRECT)
  return new URL(res.headers()['location'], baseURL)
}

test.describe('as a guest', () => {
  const PROTECTED = ['/profile', `/tickets/${MISSING_ID}`, '/tickets', '/admin', '/admin/walks']

  for (const path of PROTECTED) {
    test(`${path} redirects to login and back`, async ({ request, baseURL }) => {
      const location = await redirectOf(request, path, baseURL!)

      expect(location.pathname).toBe('/login')
      expect(location.searchParams.get('returnUrl')).toBe(path)
    })
  }

  test('the browser ends on the login page', async ({ page }) => {
    await page.goto('/profile')

    await expect(page).toHaveURL((url) => url.pathname === '/login' && url.searchParams.get('returnUrl') === '/profile')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Войти')
  })

  test('a path that only starts like a protected one is not protected', async ({ request }) => {
    const res = await request.get('/profiles', { maxRedirects: 0 })
    expect(res.status()).toBe(404)
  })
})

test.describe('as a signed-in user', () => {
  test.use({ storageState: USER_STATE })

  for (const path of ['/admin', '/admin/walks', '/admin/users']) {
    test(`${path} sends a non-admin to the home page`, async ({ request, baseURL }) => {
      const location = await redirectOf(request, path, baseURL!)

      expect(location.pathname).toBe('/')
      expect(location.search).toBe('')
    })
  }

  test('the browser ends on the home page, and the profile still works', async ({ page, request }) => {
    await page.goto('/admin/walks')
    await expect(page).toHaveURL((url) => url.pathname === '/')

    const profile = await request.get('/profile', { maxRedirects: 0 })
    expect(profile.status()).toBe(200)
  })

  const AUTH_PAGE_REDIRECTS: [string, string][] = [
    ['/login', '/'],
    ['/register', '/'],
    ['/login?returnUrl=%2Fprofile', '/profile'],
    ['/login?callbackUrl=%2Fwalks', '/walks'],
    ['/login?returnUrl=%2Fprofile&callbackUrl=%2Fwalks', '/profile'],
  ]

  for (const [path, target] of AUTH_PAGE_REDIRECTS) {
    test(`${path} sends a signed-in user to ${target}`, async ({ request, baseURL }) => {
      const location = await redirectOf(request, path, baseURL!)

      expect(location.origin).toBe(new URL(baseURL!).origin)
      expect(location.pathname).toBe(target)
    })
  }

  const HOSTILE_RETURN_URLS = [
    'https://evil.example',
    '//evil.example',
    '/\\evil.example',
    '%2F%2Fevil.example',
    'javascript:alert(1)',
    '/\t/evil.example',
    '/\n/evil.example',
  ]

  for (const returnUrl of HOSTILE_RETURN_URLS) {
    test(`returnUrl ${JSON.stringify(returnUrl)} stays on the site`, async ({ request, baseURL }) => {
      const location = await redirectOf(request, `/login?returnUrl=${encodeURIComponent(returnUrl)}`, baseURL!)

      expect(location.origin).toBe(new URL(baseURL!).origin)
      expect(location.pathname).toBe('/')
    })
  }

  test('the browser on /login ends on the home page', async ({ page }) => {
    await page.goto('/login')
    await expect(page).toHaveURL((url) => url.pathname === '/')
  })
})
