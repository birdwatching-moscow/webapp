import type { Locator, Page } from '@playwright/test'

export class CheckoutReturnPage {
  /** «Обрабатываем платёж...» first, then the final state. */
  readonly message: Locator

  constructor(private readonly page: Page) {
    this.message = page.locator('main p[aria-live="polite"]')
  }

  async goto(orderId: string): Promise<void> {
    await this.page.goto(`/checkout/return?orderId=${encodeURIComponent(orderId)}`)
  }
}
