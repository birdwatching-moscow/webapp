/* eslint-disable react-hooks/rules-of-hooks */
import { test as base, expect, type Page } from '@playwright/test'
import { LoginPage } from '../pages/LoginPage'
import { ExpeditionsPage } from '../pages/ExpeditionsPage'
import { ProfilePage } from '../pages/ProfilePage'
import { WalkPage } from '../pages/WalkPage'
import { CheckoutModal } from '../pages/CheckoutModal'
import { StubPaymentPage } from '../pages/StubPaymentPage'
import { CheckoutReturnPage } from '../pages/CheckoutReturnPage'
import { TicketPage } from '../pages/TicketPage'
import { RegisterPage } from '../pages/RegisterPage'
import { AdminPage } from '../pages/AdminPage'
import { uniqueIp } from '../support/isolation'
import { connectTestDb, type TestDb } from '../support/db'
import { ADMIN_STATE } from '../support/authStates'
import { watchPage, type PageHealth } from '../support/pageHealth'
import { CookieBanner } from '../pages/CookieBanner'
import { cleanupTag, p3Name, p3Tag } from '../support/adminDb'

let p3Counter = 0

let ipCounter = 0

type Fixtures = {
  loginPage: LoginPage
  expeditionsPage: ExpeditionsPage
  profilePage: ProfilePage
  walkPage: WalkPage
  checkoutModal: CheckoutModal
  stubPaymentPage: StubPaymentPage
  checkoutReturnPage: CheckoutReturnPage
  ticketPage: TicketPage
  registerPage: RegisterPage
  adminPage: AdminPage
  /** A second browser window signed in as the seeded admin, next to the test's own (guest) page. */
  adminView: Page
  /** Records browser errors and answers allowlisted third parties locally (e2e/support/pageHealth.ts). */
  health: PageHealth
  /** A visitor's window (no session), next to the admin's own page. */
  guestView: Page
  /**
   * admin-edit: this attempt's tag and a namer for the rows it creates; after the test (also after a
   * failure) its own rows are deleted. Seeded P3 rows are restored by the spec file that owns them.
   */
  p3: { tag: string; name(label: string): string }
}

type Options = {
  /** Give this test its own X-Real-IP, so per-IP rate limits never carry over between tests (local target only). */
  isolateIp: boolean
  /** 'accepted' stores the cookie choice before any page script runs, so the banner never shows. */
  cookieConsent: 'accepted' | 'unset'
}

type WorkerFixtures = {
  /** Local test database (refuses anything but localhost). */
  db: TestDb
}

export const test = base.extend<Fixtures & Options, WorkerFixtures>({
  isolateIp: [false, { option: true }],
  cookieConsent: ['unset', { option: true }],

  context: async ({ context, cookieConsent }, use) => {
    if (cookieConsent === 'accepted') {
      await context.addInitScript((key) => localStorage.setItem(key, 'accepted'), CookieBanner.STORAGE_KEY)
    }
    await use(context)
  },

  // A visitor: no session, but the project's cookie choice and (with isolateIp) the test's own IP
  guestView: async ({ browser, baseURL, httpCredentials, extraHTTPHeaders, cookieConsent }, use) => {
    const context = await browser.newContext({ baseURL, httpCredentials, extraHTTPHeaders })
    if (cookieConsent === 'accepted') {
      await context.addInitScript((key) => localStorage.setItem(key, 'accepted'), CookieBanner.STORAGE_KEY)
    }
    await use(await context.newPage())
    await context.close()
  },

  p3: async ({ db }, use, testInfo) => {
    const tag = p3Tag(testInfo, ++p3Counter)
    try {
      await use({ tag, name: (label: string) => p3Name(tag, label) })
    } finally {
      await cleanupTag(db, tag)
    }
  },

  health: async ({ page, baseURL }, use) => {
    await use(await watchPage(page, baseURL!))
  },

  // The app reads X-Real-IP first (lib/clientIp.ts); in production nginx always overwrites it.
  extraHTTPHeaders: async ({ extraHTTPHeaders, isolateIp }, use, testInfo) => {
    if (!isolateIp) {
      await use(extraHTTPHeaders)
      return
    }
    const ip = uniqueIp(testInfo.workerIndex, ipCounter++)
    await use({ ...extraHTTPHeaders, 'x-real-ip': ip })
  },

  db: [
    async ({}, use) => {
      const db = await connectTestDb()
      await use(db)
      await db.$disconnect()
    },
    { scope: 'worker' },
  ],

  loginPage: async ({ page }, use) => {
    await use(new LoginPage(page))
  },

  expeditionsPage: async ({ page }, use) => {
    await use(new ExpeditionsPage(page))
  },

  profilePage: async ({ page }, use) => {
    await use(new ProfilePage(page))
  },

  walkPage: async ({ page }, use) => {
    await use(new WalkPage(page))
  },

  checkoutModal: async ({ page }, use) => {
    await use(new CheckoutModal(page))
  },

  stubPaymentPage: async ({ page }, use) => {
    await use(new StubPaymentPage(page))
  },

  checkoutReturnPage: async ({ page }, use) => {
    await use(new CheckoutReturnPage(page))
  },

  ticketPage: async ({ page }, use) => {
    await use(new TicketPage(page))
  },

  registerPage: async ({ page }, use) => {
    await use(new RegisterPage(page))
  },

  adminPage: async ({ page }, use) => {
    await use(new AdminPage(page))
  },

  adminView: async ({ browser, baseURL, httpCredentials }, use) => {
    // browser.newContext() would lose the project's baseURL and basic auth: pass them on
    const context = await browser.newContext({ storageState: ADMIN_STATE, baseURL, httpCredentials })
    await use(await context.newPage())
    await context.close()
  },
})

export { expect }
