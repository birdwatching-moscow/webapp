import type { Page, Locator } from '@playwright/test'

export class ProfilePage {
  readonly heading: Locator

  constructor(private readonly page: Page) {
    this.heading = page.locator('h1').first()
  }

  async goto() {
    await this.page.goto('/profile')
  }

  async headingText(): Promise<string | null> {
    await this.heading.waitFor({ state: 'visible' })
    return this.heading.textContent()
  }

  /** The profile shows one card per walk (not per order), linking to one of its tickets. */
  walkCard(walkTitle: string): Locator {
    return this.page.locator('a[href^="/tickets/"]').filter({ hasText: walkTitle })
  }

  async isRedirectedToLogin(): Promise<boolean> {
    await this.page.waitForURL(/\/login/, { timeout: 5000 }).catch(() => null)
    return this.page.url().includes('/login')
  }
}
