import type { Locator, Page } from '@playwright/test'
import { AUTH_LABELS } from '@/lib/auth-labels'
import { OtpStep } from './OtpStep'

const ASP = AUTH_LABELS.adminSetPassword

/** /login: email → (name, for a new email) → code → (password, or a first password, for an admin). */
export class LoginPage {
  readonly heading: Locator
  readonly emailInput: Locator
  readonly requestCodeButton: Locator
  readonly registerLink: Locator
  readonly nameInput: Locator
  readonly passwordInput: Locator
  readonly passwordSubmit: Locator
  readonly forgotPasswordLink: Locator
  /** Field-level errors (role=alert under the input) and the form error. */
  readonly alerts: Locator
  /** Non-error status at the code step, e.g. «Новый код отправлен». */
  readonly notice: Locator
  readonly newPasswordInput: Locator
  readonly confirmPasswordInput: Locator
  readonly setPasswordSubmit: Locator
  readonly code: OtpStep

  constructor(private readonly page: Page) {
    this.heading = page.getByRole('heading', { level: 1 })
    this.emailInput = page.getByRole('textbox', { name: AUTH_LABELS.common.emailField })
    this.requestCodeButton = page.getByRole('button', { name: AUTH_LABELS.loginCode.requestCode })
    this.registerLink = page.getByRole('link', { name: 'Зарегистрироваться' })
    this.nameInput = page.getByRole('textbox', { name: 'Имя' })
    this.passwordInput = page.getByLabel(AUTH_LABELS.common.passwordField, { exact: true })
    this.passwordSubmit = page.getByRole('button', { name: AUTH_LABELS.adminPassword.submit, exact: true })
    this.forgotPasswordLink = page.getByRole('link', { name: AUTH_LABELS.login.resetLink })
    this.alerts = page.locator('main [role="alert"]')
    this.notice = page.locator('main [role="status"]')
    this.newPasswordInput = page.getByLabel(ASP.passwordField, { exact: true })
    this.confirmPasswordInput = page.getByLabel(ASP.confirmField, { exact: true })
    this.setPasswordSubmit = page.getByRole('button', { name: ASP.submit })
    this.code = new OtpStep(page)
  }

  async goto(query = ''): Promise<void> {
    await this.page.goto(`/login${query}`)
  }

  async submitEmail(email: string): Promise<void> {
    await this.emailInput.fill(email)
    await this.requestCodeButton.click()
  }

  /** «Создайте пароль»: fills the pair and presses «Сохранить и войти». */
  async setPassword(password: string, confirm = password): Promise<void> {
    await this.newPasswordInput.fill(password)
    await this.confirmPasswordInput.fill(confirm)
    await this.setPasswordSubmit.click()
  }
}
