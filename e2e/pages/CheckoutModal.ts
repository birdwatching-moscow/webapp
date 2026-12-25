import type { Locator, Page } from '@playwright/test'

export class CheckoutModal {
  readonly dialog: Locator
  readonly total: Locator
  /** Shown only once useSession has loaded: wait for it rather than for the dialog. */
  readonly payButton: Locator
  /** The modal learns the outcome by polling the order. */
  readonly paidMessage: Locator
  readonly failedMessage: Locator

  constructor(page: Page) {
    this.dialog = page.getByRole('dialog')
    this.total = this.dialog.getByTestId('checkout-modal-total')
    this.payButton = this.dialog.getByRole('button', { name: 'Оплатить', exact: true })
    this.paidMessage = this.dialog.getByText('Спасибо за покупку билета на прогулку!')
    this.failedMessage = this.dialog.getByText('Оплата не прошла')
  }
}
