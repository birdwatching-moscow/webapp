import { test as setup, expect } from '@playwright/test'
import { encode } from 'next-auth/jwt'
import { E2E_ADMIN, E2E_USER, E2E_USER2 } from '../fixtures/seedData'
import { ADMIN_STATE, USER_STATE, USER2_STATE } from '../support/authStates'

// Signs in two seeded users and the seeded admin (local target only) without the email-code login: it
// writes the same session cookie a real login would (the real login has its own tests in auth/).
// lib/auth/sessionGuard.ts rejects a token whose id/role/sessionVersion don't match the DB row, so the
// claims match what e2e/seed.ts creates (sessionVersion 0).

const AUTH_SECRET = process.env.AUTH_SECRET
const BASE_URL = process.env.BASE_URL ?? 'http://localhost:3000'
const SESSION_VERSION = 0

const ACCOUNTS = [
  { user: E2E_USER, state: USER_STATE, check: '/profile' },
  { user: E2E_USER2, state: USER2_STATE, check: '/profile' },
  { user: E2E_ADMIN, state: ADMIN_STATE, check: '/admin/walks' },
] as const

for (const { user, state, check } of ACCOUNTS) {
  setup(`authenticate as ${user.email}`, async ({ page }) => {
    if (!AUTH_SECRET) throw new Error('AUTH_SECRET is not set (the app and this setup must share it)')

    const isSecure = BASE_URL.startsWith('https')
    const cookieName = isSecure ? '__Secure-authjs.session-token' : 'authjs.session-token'

    // Same claims a real login puts in the token (auth.config.ts jwt callback)
    const token = await encode({
      token: { sub: user.id, email: user.email, name: user.name, id: user.id, role: user.role, sessionVersion: SESSION_VERSION },
      secret: AUTH_SECRET,
      salt: cookieName,
    })

    await page.context().addCookies([
      {
        name: cookieName,
        value: token,
        domain: new URL(BASE_URL).hostname,
        path: '/',
        httpOnly: true,
        secure: isSecure,
        sameSite: 'Lax',
      },
    ])

    // Verify the session works before saving
    await page.goto(check)
    await expect(page).toHaveURL((url) => url.pathname === check)
    if (check === '/profile') await expect(page.getByText(user.email)).toBeVisible()
    else await expect(page.getByRole('heading', { level: 1 })).toHaveText('Прогулки')

    await page.context().storageState({ path: state })
  })
}
