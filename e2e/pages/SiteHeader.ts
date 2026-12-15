import type { Locator, Page } from '@playwright/test'

/** components/Header.tsx: desktop nav, and on a phone the hamburger and its overlay. */
export class SiteHeader {
  static readonly NAV_LABELS = ['Прогулки', 'Экспедиции', 'Частные', 'Книга', 'О проекте'] as const

  readonly root: Locator
  readonly desktopNav: Locator
  readonly openMenuButton: Locator
  readonly closeMenuButton: Locator
  /** Present only while the menu is open. */
  readonly overlayNav: Locator

  constructor(page: Page) {
    this.root = page.getByRole('banner')
    // Both navs are plain <nav>: the desktop one is always in the DOM (hidden by CSS on a phone), the
    // overlay one only while open. Selected by DOM order: getByRole would skip the hidden desktop nav.
    this.desktopNav = this.root.locator('nav').first()
    this.openMenuButton = this.root.getByRole('button', { name: 'Открыть меню' })
    this.closeMenuButton = this.root.getByRole('button', { name: 'Закрыть меню' })
    this.overlayNav = this.root.locator('nav').nth(1)
  }

  /** Internal hrefs of a nav, in order (the DOM, regardless of what CSS shows). */
  static async hrefs(nav: Locator): Promise<string[]> {
    return nav.getByRole('link').evaluateAll((links) => links.map((a) => a.getAttribute('href') ?? ''))
  }
}
