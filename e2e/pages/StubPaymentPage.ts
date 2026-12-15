import type { Locator, Page } from '@playwright/test'
import { CHECKOUT_LABELS } from '@/lib/checkout-labels'
import { parseStubPaymentUrl, type StubPayment } from '../support/stubPayment'

const L = CHECKOUT_LABELS.devStub

/** The fake ЮKassa page of YOOKASSA_MODE=stub (/dev/yookassa/<paymentId>?orderId=…&amount=…). */
export class StubPaymentPage {
  readonly heading: Locator
  readonly payButton: Locator
  readonly cancelButton: Locator
  readonly status: Locator

  constructor(private readonly page: Page) {
    this.heading = page.getByRole('heading', { name: L.title })
    this.payButton = page.getByRole('button', { name: L.pay, exact: true })
    this.cancelButton = page.getByRole('button', { name: L.cancel, exact: true })
    this.status = page.getByRole('status')
  }

  async waitForRedirect(): Promise<StubPayment> {
    await this.page.waitForURL(/\/dev\/yookassa\/stub_/)
    return parseStubPaymentUrl(this.page.url())
  }
}
