import type { Locator, Page } from '@playwright/test'

/** components/Footer.tsx. */
export class SiteFooter {
  static readonly INTERNAL_LABELS = [
    'Прогулки', 'Экспедиции', 'Частные', 'О проекте', 'FAQ', 'Книга', 'Сертификаты', 'BirdID', 'Оферта',
  ] as const

  readonly root: Locator
  readonly mailLink: Locator
  readonly externalLinks: Locator

  constructor(page: Page) {
    this.root = page.getByRole('contentinfo')
    this.mailLink = this.root.locator('a[href^="mailto:"]')
    this.externalLinks = this.root.locator('a[href^="http"]')
  }
}
