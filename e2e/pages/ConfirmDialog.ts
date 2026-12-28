import type { Locator, Page } from '@playwright/test'

/** components/ui/modal: a confirmation dialog found by its title. */
export class ConfirmDialog {
  readonly root: Locator

  constructor(page: Page, title: string) {
    this.root = page.getByRole('dialog', { name: title })
  }

  button(name: string): Locator {
    return this.root.getByRole('button', { name, exact: true })
  }
}
