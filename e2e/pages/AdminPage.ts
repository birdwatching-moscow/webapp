import type { Locator, Page, Response } from '@playwright/test'

/** Any /admin/* page: the layout's sidebar brand, the page h1, and the error boundary. */
export class AdminPage {
  readonly heading: Locator
  readonly brand: Locator
  readonly errorBoundary: Locator
  readonly main: Locator

  constructor(private readonly page: Page) {
    this.heading = page.getByRole('heading', { level: 1 })
    this.brand = page.getByText('Админка', { exact: true })
    this.errorBoundary = page.getByText('Не удалось загрузить страницу')
    this.main = page.locator('main')
  }

  async goto(path: string): Promise<Response | null> {
    return this.page.goto(path)
  }
}
