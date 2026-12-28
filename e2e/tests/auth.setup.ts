import { test as setup, expect } from '@playwright/test'
import { E2E_ADMIN, E2E_SUPERADMIN, E2E_USER, E2E_USER2 } from '../fixtures/seedData'
import { ADMIN_STATE, SUPERADMIN_STATE, USER_STATE, USER2_STATE } from '../support/authStates'
import { mintSessionCookie } from '../support/sessionCookie'

// Signs in two seeded users, the admin and the superadmin (local target only) without the email-code
// login: it writes the same session cookie a real login would (the real login has its own tests in
// auth/). lib/auth/sessionGuard.ts rejects a token whose id/role/sessionVersion don't match the DB row,
// so the claims match what e2e/seed.ts creates (sessionVersion 0).

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:3000'
const SESSION_VERSION = 0

const ACCOUNTS = [
  { user: E2E_USER, state: USER_STATE, check: '/profile' },
  { user: E2E_USER2, state: USER2_STATE, check: '/profile' },
  { user: E2E_ADMIN, state: ADMIN_STATE, check: '/admin/walks' },
  { user: E2E_SUPERADMIN, state: SUPERADMIN_STATE, check: '/admin/walks' },
] as const

for (const { user, state, check } of ACCOUNTS) {
  setup(`authenticate as ${user.email}`, async ({ page }) => {
    await page.context().addCookies([
      await mintSessionCookie({ user, sessionVersion: SESSION_VERSION, baseURL: BASE_URL, secret: process.env.AUTH_SECRET ?? '' }),
    ])

    // Verify the session works before saving
    await page.goto(check)
    await expect(page).toHaveURL((url) => url.pathname === check)
    if (check === '/profile') await expect(page.getByText(user.email)).toBeVisible()
    else await expect(page.getByRole('heading', { level: 1 })).toHaveText('Прогулки')

    await page.context().storageState({ path: state })
  })
}
