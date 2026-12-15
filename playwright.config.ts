import { defineConfig, devices } from '@playwright/test'
import { USER_STATE } from './e2e/support/authStates'

// Two targets (dev/specs/e2e-coverage/spec.md):
// - local (BASE_URL on localhost, the default): the app built from this checkout on a DB seeded by
//   `pnpm e2e:seed`; runs every project. CI: the "E2E (local app)" job in ci.yml.
// - staging (BASE_URL=https://…): only the read-only `smoke` project, after each deploy (playwright.yml).

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:3000'
const { hostname, port } = new URL(BASE_URL)
const IS_LOCAL = ['localhost', '127.0.0.1'].includes(hostname)
const CI = !!process.env.CI

const SERVER_START_TIMEOUT_MS = 120_000
const PURCHASE_TEST_TIMEOUT_MS = 60_000
/** postCheckout may wait out the 60 s checkout rate-limit window once. */
const API_TEST_TIMEOUT_MS = 90_000

export default defineConfig({
  testDir: './e2e/tests',
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  workers: CI ? 1 : undefined,
  reporter: CI ? [['html', { open: 'never' }], ['list']] : [['html', { open: 'never' }]],

  use: {
    baseURL: BASE_URL,
    trace: 'on-first-retry',
    httpCredentials: process.env.STAGING_USER && process.env.STAGING_PASS
      ? { username: process.env.STAGING_USER, password: process.env.STAGING_PASS }
      : undefined, // Basic Auth for staging (nginx .htpasswd_staging)
  },

  // Local target: start the production build (pnpm build first) on BASE_URL's port. Outside CI a server
  // already answering there is reused, so point BASE_URL at a free port if `pnpm dev` holds :3000.
  webServer: IS_LOCAL
    ? {
        command: 'pnpm start',
        url: BASE_URL,
        timeout: SERVER_START_TIMEOUT_MS,
        reuseExistingServer: !CI,
        stdout: 'pipe',
        env: {
          PORT: port || '3000',
          YOOKASSA_MODE: 'stub',
          YOOKASSA_VERIFY_IP: 'false',
          APP_URL: BASE_URL,
          AUTH_URL: BASE_URL,
        },
      }
    : undefined,

  projects: [
    {
      name: 'setup',
      testMatch: /auth\.setup\.ts/,
    },
    {
      // Read-only, no login and no seeded data needed: also runs against staging
      name: 'smoke',
      testMatch: /smoke\/.+\.spec\.ts/,
      use: { ...devices['Desktop Chrome'] },
    },
    {
      // Each describe picks its user (or a guest) with test.use({ storageState })
      name: 'api',
      testMatch: /api\/.+\.spec\.ts/,
      timeout: API_TEST_TIMEOUT_MS,
      use: { storageState: USER_STATE },
      dependencies: ['setup'],
    },
    {
      // Shares the hold walk and the buy walk's seat count: one test at a time
      name: 'purchase',
      testMatch: /purchase\/.+\.spec\.ts/,
      fullyParallel: false,
      timeout: PURCHASE_TEST_TIMEOUT_MS,
      use: { ...devices['Desktop Chrome'], storageState: USER_STATE },
      dependencies: ['setup'],
    },
  ],
})
