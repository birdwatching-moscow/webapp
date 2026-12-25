import type { FrameLocator, Locator, Page } from '@playwright/test'
import { CHECKOUT_LABELS } from '@/lib/checkout-labels'
import { parseStubPaymentUrl, type StubPayment } from '../support/stubPayment'

const L = CHECKOUT_LABELS.devStub

/**
 * The dev payment page of ROBOKASSA_MODE=stub (/dev/robokassa/<invId>?orderId=…&amount=…), shown in the
 * checkout modal's iframe in place of the Robokassa form.
 */
export class StubPaymentPage {
  readonly iframe: Locator
  readonly frame: FrameLocator
  readonly heading: Locator
  readonly payButton: Locator
  readonly cancelButton: Locator
  readonly status: Locator

  constructor(page: Page) {
    this.iframe = page.locator(`iframe[title="${CHECKOUT_LABELS.widget.stubFrameTitle}"]`)
    this.frame = this.iframe.contentFrame()
    this.heading = this.frame.getByRole('heading', { name: L.title })
    this.payButton = this.frame.getByRole('button', { name: L.pay, exact: true })
    this.cancelButton = this.frame.getByRole('button', { name: L.cancel, exact: true })
    this.status = this.frame.getByRole('status')
  }

  /** Waits for the stub page in the modal and returns the invoice it stands for. */
  async waitForPayment(): Promise<StubPayment> {
    await this.heading.waitFor()
    const src = await this.iframe.getAttribute('src')
    if (!src) throw new Error('The stub payment iframe has no src')
    return parseStubPaymentUrl(src)
  }
}
