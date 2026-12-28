import type { Locator, Page } from '@playwright/test'

/**
 * What the admin walk and expedition forms share (they use the same form sections). Most fields have a
 * bare <label> with no for/id (e2e-p3 Finding 1), so a field is found through the container that holds
 * its label text; labels that repeat on one page are scoped by their section.
 */
export class AdminEventForm {
  readonly backButton: Locator
  readonly createDraftButton: Locator
  readonly publishButton: Locator
  readonly saveButton: Locator
  readonly badge: Locator
  readonly deleteDraftButton: Locator
  readonly reactivateButton: Locator
  readonly addTicketTypeButton: Locator
  readonly coverUrl: Locator
  readonly coverCredit: Locator
  readonly coverAlt: Locator

  constructor(protected readonly page: Page, { back }: { back: string }) {
    this.backButton = page.getByRole('button', { name: back })
    this.createDraftButton = page.getByRole('button', { name: 'Создать черновик' })
    this.publishButton = page.getByRole('button', { name: 'Опубликовать', exact: true })
    this.saveButton = page.getByRole('button', { name: 'Сохранить', exact: true })
    this.badge = page.locator('[class*="topBarRight"] [class*="badge"]')
    this.deleteDraftButton = page.getByRole('button', { name: 'Удалить черновик', exact: true })
    this.reactivateButton = page.getByRole('button', { name: 'Вернуть в активные' })
    this.addTicketTypeButton = page.getByRole('button', { name: /^\+ Добавить тип/ })
    this.coverUrl = page.getByPlaceholder('https://...').first()
    this.coverCredit = page.getByLabel('Подпись к фото').first()
    this.coverAlt = page.getByLabel('Что на фото').first()
  }

  /**
   * Opens a form page and waits until it has hydrated. A field edited before hydration is reset to the
   * server's value when React takes over, so the test's change would be silently lost.
   */
  protected async open(path: string): Promise<void> {
    await this.page.goto(path)
    await this.page.waitForLoadState('networkidle')
  }

  /** The input, textarea or select of the field whose label reads exactly `label`, within `scope`. */
  field(label: string, scope: Page | Locator = this.page): Locator {
    return scope
      .locator('div')
      .filter({ has: this.page.locator('label', { hasText: new RegExp(`^${label}$`) }) })
      .last()
      .locator('input, textarea, select')
      .first()
  }

  /** A form section, found by its h2. */
  section(title: string): Locator {
    return this.page.locator('section').filter({ has: this.page.getByRole('heading', { level: 2, name: title, exact: true }) })
  }

  get title(): Locator {
    return this.page.getByLabel('Название', { exact: true })
  }

  ticketName(index: number): Locator {
    return this.page.getByPlaceholder('Название типа').nth(index)
  }

  ticketPrice(index: number): Locator {
    return this.page.getByPlaceholder('Не указана').nth(index)
  }

  ticketQuantity(index: number): Locator {
    return this.page.getByPlaceholder('0', { exact: true }).nth(index)
  }

  ticketDescription(index: number): Locator {
    return this.page.getByPlaceholder('Описание (необязательно)').nth(index)
  }

  message(text: string | RegExp): Locator {
    return this.page.getByText(text)
  }
}
