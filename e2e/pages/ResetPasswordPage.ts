import type { Locator, Page } from '@playwright/test'
import { AUTH_LABELS } from '@/lib/auth-labels'
import { ROUTES } from '@/utils/routes'

const L = AUTH_LABELS.resetConfirm
const ASP = AUTH_LABELS.adminSetPassword

/** The mailed reset link: a new password pair for one token. */
export class ResetPasswordPage {
  readonly heading: Locator
  readonly newPasswordInput: Locator
  readonly confirmInput: Locator
  readonly submitButton: Locator
  readonly requestNewLink: Locator
  /** The form error (field errors are found by their text). */
  readonly error: Locator

  constructor(private readonly page: Page) {
    this.heading = page.getByRole('heading', { level: 1 })
    this.newPasswordInput = page.getByLabel(L.newPasswordField, { exact: true })
    this.confirmInput = page.getByLabel(ASP.confirmField, { exact: true })
    this.submitButton = page.getByRole('button', { name: L.submit })
    this.requestNewLink = page.getByRole('link', { name: L.requestNewLink })
    this.error = page.locator('main > p[role="alert"]')
  }

  /** The link as the mail carries it; the hidden segment comes from ROUTES, never typed. */
  async goto(rawToken: string): Promise<void> {
    await this.page.goto(`${ROUTES.resetPassword}/${rawToken}`)
  }

  async submit(password: string, confirm = password): Promise<void> {
    await this.newPasswordInput.fill(password)
    await this.confirmInput.fill(confirm)
    await this.submitButton.click()
  }
}
