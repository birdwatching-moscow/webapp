import type { Locator, Page, Response } from '@playwright/test'

/** /expeditions/<slug> as a visitor sees it. */
export class PublicExpedition {
  readonly heading: Locator
  readonly soldOutBanner: Locator
  readonly waitlistHeading: Locator
  readonly requestButton: Locator
  readonly heroSignUp: Locator

  constructor(private readonly page: Page) {
    this.heading = page.getByRole('heading', { level: 1 })
    this.soldOutBanner = page.getByText('Мест нет', { exact: true })
    this.waitlistHeading = page.getByRole('heading', { name: 'Запишитесь в лист ожидания' })
    this.requestButton = page.getByRole('button', { name: 'Оставить заявку', exact: true })
    this.heroSignUp = page.getByRole('link', { name: 'Записаться', exact: true })
  }

  async goto(slug: string): Promise<Response | null> {
    return this.page.goto(`/expeditions/${slug}`)
  }

  /** The programme tab «N день» (the page uses this form for every number: Finding 5). */
  dayTab(number: number): Locator {
    return this.page.getByRole('tab', { name: new RegExp(`^${number}\\s`) })
  }

  async isListed(slug: string): Promise<boolean> {
    await this.page.goto('/expeditions')
    return (await this.page.locator(`a[href="/expeditions/${slug}"]`).count()) > 0
  }
}
