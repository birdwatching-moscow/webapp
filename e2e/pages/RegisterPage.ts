import type { Locator, Page } from '@playwright/test'
import { AUTH_LABELS } from '@/lib/auth-labels'
import { OtpStep } from './OtpStep'

/** /register: name and email → code. */
export class RegisterPage {
  readonly heading: Locator
  readonly nameInput: Locator
  readonly emailInput: Locator
  readonly submitButton: Locator
  readonly alerts: Locator
  readonly code: OtpStep

  constructor(private readonly page: Page) {
    this.heading = page.getByRole('heading', { level: 1 })
    this.nameInput = page.getByRole('textbox', { name: AUTH_LABELS.register.nameField })
    this.emailInput = page.getByRole('textbox', { name: AUTH_LABELS.common.emailField })
    this.submitButton = page.getByRole('button', { name: AUTH_LABELS.loginCode.requestCode })
    this.alerts = page.locator('main [role="alert"]')
    this.code = new OtpStep(page)
  }

  async goto(): Promise<void> {
    await this.page.goto('/register')
  }

  async submit(name: string, email: string): Promise<void> {
    await this.nameInput.fill(name)
    await this.emailInput.fill(email)
    await this.submitButton.click()
  }
}
