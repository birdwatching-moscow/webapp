import type { Locator, Page } from '@playwright/test'
import { AdminEventForm } from './AdminEventForm'

/** /admin/walks/new and /admin/walks/<id>. */
export class AdminWalkForm extends AdminEventForm {
  readonly publishedBanner: Locator
  readonly cancelWalkButton: Locator
  readonly walkTab: Locator
  readonly infoTab: Locator
  readonly uploadButton: Locator

  constructor(page: Page) {
    super(page, { back: '← Прогулки' })
    this.publishedBanner = page.getByText('Прогулка успешно опубликована')
    this.cancelWalkButton = page.getByRole('button', { name: 'Отменить прогулку', exact: true })
    this.walkTab = page.getByRole('button', { name: 'Описание прогулки' })
    this.infoTab = page.getByRole('button', { name: 'Информация в билете' })
    this.uploadButton = page.getByRole('button', { name: 'Загрузить фото' })
  }

  async gotoNew(): Promise<void> {
    await this.page.goto('/admin/walks/new')
  }

  async goto(id: string): Promise<void> {
    await this.page.goto(`/admin/walks/${id}`)
  }

  get guide(): Locator {
    return this.field('Гид')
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
