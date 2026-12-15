import type { Locator, Page } from '@playwright/test'
import { AdminEventForm } from './AdminEventForm'

/** /admin/expeditions/new and /admin/expeditions/<id>: tabs «Описание экспедиции» and «Программа (N)». */
export class AdminExpeditionForm extends AdminEventForm {
  readonly publishedBanner: Locator
  readonly cancelButton: Locator
  readonly mainTab: Locator
  readonly programmeTab: Locator
  readonly addDayZeroButton: Locator
  readonly spotsLeft: Locator
  readonly addGalleryPhotoButton: Locator

  constructor(page: Page) {
    super(page, { back: '← Экспедиции' })
    this.publishedBanner = page.getByText('Экспедиция успешно опубликована')
    this.cancelButton = page.getByRole('button', { name: 'Отменить экспедицию', exact: true })
    this.mainTab = page.getByRole('button', { name: 'Описание экспедиции' })
    this.programmeTab = page.getByRole('button', { name: /^Программа/ })
    this.addDayZeroButton = page.getByRole('button', { name: '+ Добавить день 0' })
    this.spotsLeft = page.getByLabel('Мест осталось')
    this.addGalleryPhotoButton = page.getByRole('button', { name: '+ Добавить фото' })
  }

  async gotoNew(): Promise<void> {
    await this.open('/admin/expeditions/new')
  }

  async goto(id: string): Promise<void> {
    await this.open(`/admin/expeditions/${id}`)
  }

  get spotsTotal(): Locator {
    return this.field('Мест всего', this.section('Места'))
  }

  /** «Короткое описание» (the main section's description). */
  get description(): Locator {
    return this.field('Короткое описание')
  }

  get aboutText(): Locator {
    return this.field('Текст', this.section('О поездке'))
  }

  included(index: number): Locator {
    return this.page.getByPlaceholder('Например: Трансфер по маршруту').nth(index)
  }

  excluded(index: number): Locator {
    return this.page.getByPlaceholder('Например: Авиаперелёт').nth(index)
  }

  addButtonIn(section: string): Locator {
    return this.section(section).getByRole('button', { name: /^\+ Добавить/ })
  }

  checklistTitle(index: number): Locator {
    return this.page.getByPlaceholder('Например: Что взять с собой').nth(index)
  }

  guide(name: string): Locator {
    return this.page.getByRole('checkbox', { name, exact: true })
  }

  /** A day card on the «Программа» tab, by its heading «День N». */
  day(number: number): Locator {
    return this.page.locator('[draggable]').filter({ has: this.page.getByRole('heading', { level: 2, name: `День ${number}`, exact: true }) })
  }

  /**
   * Drags day card `from` onto `to`. Playwright's dragTo does not fire these HTML5 drag events, so they
   * are dispatched (dragstart on the source, dragover and drop on the target, dragend on the source).
   */
  async dragDay(from: number, to: number): Promise<void> {
    const dataTransfer = await this.page.evaluateHandle(() => new DataTransfer())
    await this.day(from).dispatchEvent('dragstart', { dataTransfer })
    await this.day(to).dispatchEvent('dragenter', { dataTransfer })
    await this.day(to).dispatchEvent('dragover', { dataTransfer })
    await this.day(to).dispatchEvent('drop', { dataTransfer })
    await this.day(from).dispatchEvent('dragend', { dataTransfer })
  }

  dayTitle(number: number): Locator {
    return this.day(number).getByPlaceholder('Например: Перелёт и заселение')
  }

  dayDescription(number: number): Locator {
    return this.field('Описание', this.day(number))
  }

  dayPhotoUrl(number: number): Locator {
    return this.day(number).getByPlaceholder('https://...')
  }

  dayPhotoCredit(number: number): Locator {
    return this.day(number).getByPlaceholder('Вид птицы и автор фото')
  }
}
