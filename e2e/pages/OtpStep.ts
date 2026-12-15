import type { Locator, Page } from '@playwright/test'
import { LOGIN_CODE_LENGTH } from '@/lib/constants'
import { AUTH_LABELS } from '@/lib/auth-labels'

/** The 4-box code step shared by /login and /register (components/auth/OtpStep.tsx). */
export class OtpStep {
  readonly heading: Locator
  readonly digits: Locator
  readonly backButton: Locator
  readonly resendButton: Locator
  readonly error: Locator

  constructor(private readonly page: Page) {
    this.heading = page.getByRole('heading', { level: 1 })
    this.digits = page.getByRole('group', { name: 'Код подтверждения' }).getByRole('textbox')
    this.backButton = page.getByRole('button', { name: 'Назад', exact: true })
    this.resendButton = page.getByRole('button', { name: AUTH_LABELS.loginCode.resendCode })
    this.error = page.locator('main p[role="alert"]')
  }

  digit(index: number): Locator {
    return this.page.getByRole('textbox', { name: `Цифра ${index + 1} из ${LOGIN_CODE_LENGTH}` })
  }

  subtitle(text: string): Locator {
    return this.page.getByText(text, { exact: true })
  }

  /** Typing the last digit submits the code. */
  async enterCode(code: string): Promise<void> {
    for (const [index, char] of [...code].entries()) await this.digit(index).fill(char)
  }
}
