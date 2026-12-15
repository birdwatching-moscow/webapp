import type { Locator, Page, Response } from '@playwright/test'

export class TicketPage {
  readonly heading: Locator
  readonly walkLink: Locator

  constructor(private readonly page: Page) {
    this.heading = page.getByRole('heading', { level: 1 })
    this.walkLink = page.getByRole('link', { name: 'Страница прогулки' })
  }

  async goto(ticketId: string): Promise<Response | null> {
    return this.page.goto(`/tickets/${ticketId}`)
  }
}
