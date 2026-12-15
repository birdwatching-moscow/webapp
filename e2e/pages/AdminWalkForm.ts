import type { Locator, Page } from '@playwright/test'

/**
 * /admin/walks/new and /admin/walks/<id>. Most fields have a bare <label> with no for/id (an a11y
 * finding, e2e-p3 Finding 1), so a field is found through the container that holds its label text.
 */
export class AdminWalkForm {
  readonly backButton: Locator
  readonly createDraftButton: Locator
  readonly publishButton: Locator
  readonly saveButton: Locator
  readonly badge: Locator
  readonly publishedBanner: Locator
  readonly cancelWalkButton: Locator
  readonly deleteDraftButton: Locator
  readonly reactivateButton: Locator
  readonly walkTab: Locator
  readonly infoTab: Locator
  readonly addTicketTypeButton: Locator
  readonly coverUrl: Locator
  readonly coverCredit: Locator
  readonly uploadButton: Locator

  constructor(private readonly page: Page) {
    this.backButton = page.getByRole('button', { name: '← Прогулки' })
    this.createDraftButton = page.getByRole('button', { name: 'Создать черновик' })
    this.publishButton = page.getByRole('button', { name: 'Опубликовать', exact: true })
    this.saveButton = page.getByRole('button', { name: 'Сохранить', exact: true })
    this.badge = page.locator('[class*="topBarRight"] [class*="badge"]')
    this.publishedBanner = page.getByText('Прогулка успешно опубликована')
    this.cancelWalkButton = page.getByRole('button', { name: 'Отменить прогулку', exact: true })
    this.deleteDraftButton = page.getByRole('button', { name: 'Удалить черновик', exact: true })
    this.reactivateButton = page.getByRole('button', { name: 'Вернуть в активные' })
    this.walkTab = page.getByRole('button', { name: 'Описание прогулки' })
    this.infoTab = page.getByRole('button', { name: 'Информация в билете' })
    this.addTicketTypeButton = page.getByRole('button', { name: /^\+ Добавить тип/ })
    this.coverUrl = page.getByPlaceholder('https://...')
    this.coverCredit = page.getByLabel('Подпись к фото')
    this.uploadButton = page.getByRole('button', { name: 'Загрузить фото' })
  }

  async gotoNew(): Promise<void> {
    await this.page.goto('/admin/walks/new')
  }

  async goto(id: string): Promise<void> {
    await this.page.goto(`/admin/walks/${id}`)
  }

  /** The input, textarea or select of the field whose label reads exactly `label`. */
  field(label: string): Locator {
    return this.page
      .locator('div')
      .filter({ has: this.page.locator('label', { hasText: new RegExp(`^${label}$`) }) })
      .last()
      .locator('input, textarea, select')
      .first()
  }

  get title(): Locator {
    return this.page.getByLabel('Название', { exact: true })
  }

  get guide(): Locator {
    return this.field('Гид')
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

  /** Error banner or field error text on the form. */
  message(text: string | RegExp): Locator {
    return this.page.getByText(text)
  }

  /** The «Информация в билете» tab: five required fields. */
  async fillTicketInfo(text: string): Promise<void> {
    await this.infoTab.click()
    for (const label of ['Дата и время', 'Место встречи', 'Как добраться', 'Сопровождение', 'Важная информация']) {
      await this.field(label).fill(`${label}: ${text}`)
    }
    await this.walkTab.click()
  }
}
