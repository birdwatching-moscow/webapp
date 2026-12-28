import { defineConfig, devices } from '@playwright/test'
import { ADMIN_STATE, USER_STATE } from './e2e/support/authStates'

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
/** Admin forms are long to fill. */
const ADMIN_EDIT_TEST_TIMEOUT_MS = 60_000
/** e2e-p4-login: the longest test submits eleven passwords and waits for each answer. */
const AUTH_EDGE_TEST_TIMEOUT_MS = 60_000

export default defineConfig<{ isolateIp: boolean; cookieConsent: 'accepted' | 'unset' }>({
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
          ROBOKASSA_MODE: 'stub',
          ROBOKASSA_VERIFY_IP: 'false',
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
      use: { storageState: USER_STATE, isolateIp: IS_LOCAL },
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
    {
      // Login screens, the real code and admin logins, route protection. Guest unless a describe says
      // otherwise; every test gets its own X-Real-IP, so the auth rate limits never carry over.
      name: 'auth',
      testMatch: /tests\/auth\/.+\.spec\.ts$/,
      use: { ...devices['Desktop Chrome'], isolateIp: IS_LOCAL },
      dependencies: ['setup'],
    },
    {
      // e2e-p4-login: login edge cases (finished registration, resend, refused codes, blocked accounts,
      // password reset, first admin password, sign-in limit). Changes its own P4_* rows (each restored by
      // the one spec file that owns it) and throwaway accounts, so one test at a time per file. Guest with
      // its own IP per test. Local only (needs the database).
      name: 'auth-edge',
      testMatch: /tests\/auth-edge\/.+\.spec\.ts$/,
      fullyParallel: false,
      timeout: AUTH_EDGE_TEST_TIMEOUT_MS,
      use: { ...devices['Desktop Chrome'], isolateIp: IS_LOCAL },
      dependencies: ['setup'],
    },
    {
      // Contact and waiting-list forms. Guest with its own IP per test (the contact limit is 3 per 10 minutes
      // per IP); the `adminView` fixture opens a second, admin window to check the stored request.
      name: 'forms',
      testMatch: /tests\/forms\/.+\.spec\.ts$/,
      use: { ...devices['Desktop Chrome'], isolateIp: IS_LOCAL },
      dependencies: ['setup'],
    },
    {
      // Pages that need seeded data (detail pages, BirdID); local only. Cookie banner pre-accepted.
      name: 'pages',
      testMatch: /tests\/pages\/.+\.spec\.ts$/,
      use: { ...devices['Desktop Chrome'], cookieConsent: 'accepted' },
      dependencies: ['setup'],
    },
    {
      // A 360 px phone: the narrowest common Android width. The banner is pre-accepted (on a phone it
      // covers the lower screen). Nothing here submits a form, so no isolateIp.
      name: 'mobile',
      testMatch: /tests\/mobile\/.+\.spec\.ts$/,
      use: { ...devices['Galaxy S8'], cookieConsent: 'accepted' },
      dependencies: ['setup'],
    },
    {
      // Read-only pass over the admin pages
      name: 'admin',
      testMatch: /tests\/admin\/.+\.spec\.ts$/,
      use: { ...devices['Desktop Chrome'], storageState: ADMIN_STATE },
      dependencies: ['setup'],
    },
    {
      // e2e-p3: the admin's editing work, checked on the public site and in the DB. Writes data, so local
      // only, one test at a time per file; every row it creates is tagged and deleted after the test.
      name: 'admin-edit',
      testMatch: /tests\/admin-edit\/.+\.spec\.ts$/,
      fullyParallel: false,
      timeout: ADMIN_EDIT_TEST_TIMEOUT_MS,
      use: { ...devices['Desktop Chrome'], storageState: ADMIN_STATE, cookieConsent: 'accepted' },
      dependencies: ['setup'],
    },
    {
      // e2e-p4-a11y: automated axe scans, keyboard and focus checks. Local only (needs seeded data).
      // Cookie banner pre-accepted; tests that need it unset override with test.use({ cookieConsent: 'unset' }).
      name: 'a11y',
      testMatch: /tests\/a11y\/.+\.spec\.ts$/,
      use: { ...devices['Desktop Chrome'], cookieConsent: 'accepted', isolateIp: IS_LOCAL },
      dependencies: ['setup'],
    },

    // e2e-p4-webkit: Safari and iPhone, in WebKit. They rerun existing specs (no copies) and run in their
    // own CI job, "E2E (WebKit)". Local only. Playwright WebKit is not iOS Safari: no address bar, safe
    // areas, software keyboard or autofill UI.
    {
      // Desktop layout in WebKit: read-only smoke, banner unset like `smoke`
      name: 'safari-desktop',
      testMatch: /smoke\/(public-pages|site-links|cookie-banner)\.spec\.ts$/,
      use: { ...devices['Desktop Safari'] },
    },
    {
      // A current iPhone width (390 px); the 360 px worst case is Galaxy S8 in `mobile`. site-links is left
      // out: it asserts the desktop nav, hidden at this width by design (mobile/header-menu covers it).
      name: 'iphone',
      testMatch: [/smoke\/(public-pages|cookie-banner)\.spec\.ts$/, /tests\/mobile\/.+\.spec\.ts$/],
      use: { ...devices['iPhone 13'], cookieConsent: 'accepted' },
      dependencies: ['setup'],
    },
    {
      // After `purchase`, never beside it: both buy on the buy walk and share the checkout limit
      name: 'iphone-purchase',
      testMatch: /tests\/purchase\/purchase\.spec\.ts$/,
      fullyParallel: false,
      timeout: PURCHASE_TEST_TIMEOUT_MS,
      use: { ...devices['iPhone 13'], storageState: USER_STATE, isolateIp: IS_LOCAL },
      dependencies: ['setup', 'purchase'],
    },
    {
      // The code step on a phone: the real code login and the OTP box attributes and autofill
      name: 'iphone-auth',
      testMatch: /tests\/auth\/(code-login|otp-input)\.spec\.ts$/,
      use: { ...devices['iPhone 13'], isolateIp: IS_LOCAL },
      dependencies: ['setup'],
    },
  ],
})
