import type { Locator, Page } from '@playwright/test'
import { expect } from '@playwright/test'
import { AUTH_LABELS } from '@/lib/auth-labels'

const L = AUTH_LABELS.resetRequest

/** The admin's reset-link request (reached only through «Забыли пароль?» on the password step). */
export class ResetRequestPage {
  readonly heading: Locator
  readonly emailInput: Locator
  readonly submitButton: Locator
  readonly successText: Locator

  constructor(page: Page) {
    this.heading = page.getByRole('heading', { level: 1 })
    this.emailInput = page.getByRole('textbox', { name: AUTH_LABELS.common.emailField })
    this.submitButton = page.getByRole('button', { name: L.submit })
    this.successText = page.getByText(L.successText, { exact: true })
  }

  async submit(email: string): Promise<void> {
    await this.emailInput.fill(email)
    await this.submitButton.click()
  }

  /** The same screen whether or not the email belongs to an admin. */
  async expectSuccess(): Promise<void> {
    await expect(this.heading).toHaveText(L.successTitle)
    await expect(this.successText).toBeVisible()
  }
}
