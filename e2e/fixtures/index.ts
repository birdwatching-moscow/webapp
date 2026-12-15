/* eslint-disable react-hooks/rules-of-hooks */
import { test as base, expect } from '@playwright/test'
import { LoginPage } from '../pages/LoginPage'
import { ExpeditionsPage } from '../pages/ExpeditionsPage'
import { ProfilePage } from '../pages/ProfilePage'
import { WalkPage } from '../pages/WalkPage'
import { CheckoutModal } from '../pages/CheckoutModal'
import { StubPaymentPage } from '../pages/StubPaymentPage'
import { CheckoutReturnPage } from '../pages/CheckoutReturnPage'
import { TicketPage } from '../pages/TicketPage'

type Fixtures = {
  loginPage: LoginPage
  expeditionsPage: ExpeditionsPage
  profilePage: ProfilePage
  walkPage: WalkPage
  checkoutModal: CheckoutModal
  stubPaymentPage: StubPaymentPage
  checkoutReturnPage: CheckoutReturnPage
  ticketPage: TicketPage
}

export const test = base.extend<Fixtures>({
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
})

export { expect }
