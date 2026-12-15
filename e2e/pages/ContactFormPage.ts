import type { Locator, Page } from '@playwright/test'
import { CONTACT_FORM_LABELS } from '@/lib/contact-form-labels'

/** components/ContactModal/ContactForm.tsx, in the modal or inline (scope = the dialog or the page). */
export class ContactFormPage {
  readonly name: Locator
  readonly email: Locator
  readonly message: Locator
  readonly consent: Locator
  readonly submitButton: Locator
  readonly alerts: Locator
  readonly submittedTitle: Locator
  readonly rateLimitTitle: Locator

  constructor(readonly scope: Locator | Page) {
    this.name = scope.getByPlaceholder('Имя', { exact: true })
    this.email = scope.getByPlaceholder('Email', { exact: true })
    this.message = scope.locator('textarea[name="message"]')
    this.consent = scope.getByRole('checkbox', { name: /персональных данных/ })
    this.submitButton = scope.getByRole('button', { name: 'Отправить', exact: true })
    this.alerts = scope.locator('[role="alert"]')
    this.submittedTitle = scope.getByText(CONTACT_FORM_LABELS.submittedTitle, { exact: true })
    this.rateLimitTitle = scope.getByText(CONTACT_FORM_LABELS.rateLimitTitle, { exact: true })
  }

  async fill({ name, email, message }: { name: string; email: string; message: string }): Promise<void> {
    await this.name.fill(name)
    await this.email.fill(email)
    await this.message.fill(message)
    await this.consent.check()
  }
}
