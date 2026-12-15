import type { Locator, Page, Response } from '@playwright/test'
import { CHECKOUT_LABELS } from '@/lib/checkout-labels'

export class WalkPage {
  readonly heading: Locator
  readonly soldOutBanner: Locator
  readonly heroBuyLink: Locator
  readonly paymentForm: Locator
  readonly buyButton: Locator
  readonly total: Locator
  readonly soldOutText: Locator
  readonly capacityError: Locator
  private readonly spotsLeftValue: Locator

  constructor(private readonly page: Page) {
    this.heading = page.getByRole('heading', { level: 1 })
    this.soldOutBanner = page.getByText('Билеты закончились', { exact: true })
    this.heroBuyLink = page.locator('main').getByRole('link', { name: CHECKOUT_LABELS.form.buy, exact: true })
    this.paymentForm = page.locator('#payment form')
    this.buyButton = this.paymentForm.getByRole('button', { name: CHECKOUT_LABELS.form.buy, exact: true })
    this.total = this.paymentForm.getByTestId('ticket-total')
    this.soldOutText = this.paymentForm.getByText('нет билетов')
    this.capacityError = page.getByText(CHECKOUT_LABELS.form.capacityExceeded)
    this.spotsLeftValue = page.getByTestId('spots-left')
  }

  async goto(slug: string): Promise<Response | null> {
    return this.page.goto(`/walks/${slug}`)
  }

  async spotsLeft(): Promise<number> {
    return Number((await this.spotsLeftValue.textContent())?.trim())
  }

  ticketRow(typeName: string): Locator {
    return this.paymentForm.getByTestId('ticket-row').filter({ hasText: typeName })
  }

  /** The quantity control is a custom listbox, not a <select>. */
  async setQuantity(typeName: string, quantity: number): Promise<void> {
    await this.ticketRow(typeName).locator('button[aria-haspopup="listbox"]').click()
    await this.page.getByRole('option', { name: String(quantity), exact: true }).click()
  }
}
