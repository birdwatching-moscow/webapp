import type { Locator, Page } from '@playwright/test'

/** components/CookieConsent: the choice is kept in localStorage, never sent to the server. */
export class CookieBanner {
  static readonly STORAGE_KEY = 'cookie-consent'

  readonly text: Locator
  readonly acceptButton: Locator
  readonly rejectButton: Locator
  readonly policyLink: Locator

  constructor(private readonly page: Page) {
    this.text = page.getByText('Мы используем файлы cookie и метрические данные')
    this.acceptButton = page.getByRole('button', { name: 'Принять', exact: true })
    this.rejectButton = page.getByRole('button', { name: 'Отказаться', exact: true })
    this.policyLink = page.getByRole('link', { name: 'Политике конфиденциальности' })
  }

  async stored(): Promise<string | null> {
    return this.page.evaluate((key) => localStorage.getItem(key), CookieBanner.STORAGE_KEY)
  }

  async clear(): Promise<void> {
    await this.page.evaluate((key) => localStorage.removeItem(key), CookieBanner.STORAGE_KEY)
  }
}
