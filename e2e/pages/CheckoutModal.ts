import type { Locator, Page } from '@playwright/test'

export class CheckoutModal {
  readonly dialog: Locator
  readonly total: Locator
  /** Shown only once useSession has loaded: wait for it rather than for the dialog. */
  readonly payButton: Locator

  constructor(page: Page) {
    this.dialog = page.getByRole('dialog')
    this.total = this.dialog.getByTestId('checkout-modal-total')
    this.payButton = this.dialog.getByRole('button', { name: 'Оплатить', exact: true })
  }
}
