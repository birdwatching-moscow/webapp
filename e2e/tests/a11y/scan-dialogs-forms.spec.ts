import { test, expect } from '../../fixtures'
import { devices } from '@playwright/test'
import { ADMIN_STATE, USER_STATE } from '../../support/authStates'
import { WalkPage } from '../../pages/WalkPage'
import { CheckoutModal } from '../../pages/CheckoutModal'
import { CookieBanner } from '../../pages/CookieBanner'
import { ConfirmDialog } from '../../pages/ConfirmDialog'
import { ADULT_TICKET, BUY_WALK, E2E_EXPEDITION } from '../../fixtures/seedData'
import { A11Y_BASELINE } from '../../support/a11yBaseline'
import { expectNoA11yViolations } from '../../support/a11y'

// e2e-p4-a11y SC5: dialogs and forms are clean under axe WCAG 2.1 AA.
// No scan submits a form or confirms a destructive action.

test.describe('cookie banner (cookieConsent: unset)', () => {
  test.use({ cookieConsent: 'unset' })

  test('home with cookie banner visible is clean', async ({ page }) => {
    const banner = new CookieBanner(page)
    await page.goto('/')
    await expect(banner.acceptButton).toBeVisible()
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expectNoA11yViolations(page, 'home:cookie-banner', A11Y_BASELINE)
  })
})

test('expedition waiting-list form is clean', async ({ page }) => {
  await page.goto(`/expeditions/${E2E_EXPEDITION.slug}`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(E2E_EXPEDITION.title)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expectNoA11yViolations(page, 'expedition:waiting-list', A11Y_BASELINE)
})

test('contact modal on /private-consultations is clean', async ({ page }) => {
  await page.goto('/private-consultations')
  await page.getByRole('button', { name: 'Оставить заявку', exact: true }).first().click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expectNoA11yViolations(page, 'private-consultations:contact-modal', A11Y_BASELINE)
})

test.describe('buyer state', () => {
  test.use({ storageState: USER_STATE })

  test('checkout form with ticket chosen is clean', async ({ page }) => {
    const walkPage = new WalkPage(page)
    await walkPage.goto(BUY_WALK.slug)
    await expect(walkPage.heading).toHaveText(BUY_WALK.title)
    await walkPage.setQuantity(ADULT_TICKET, 1)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expectNoA11yViolations(page, 'walk:checkout-form', A11Y_BASELINE)
  })

  test('checkout modal open is clean', async ({ page }) => {
    const walkPage = new WalkPage(page)
    const modal = new CheckoutModal(page)
    await walkPage.goto(BUY_WALK.slug)
    await expect(walkPage.heading).toHaveText(BUY_WALK.title)
    await walkPage.setQuantity(ADULT_TICKET, 1)
    await walkPage.buyButton.click()
    await expect(modal.dialog).toBeVisible()
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expectNoA11yViolations(page, 'walk:checkout-modal', A11Y_BASELINE)
  })
})

test.describe('admin state', () => {
  test.use({ storageState: ADMIN_STATE })

  test('admin FAQ confirm-delete dialog is clean', async ({ page, p3, db }) => {
    const question = p3.name('A11y FAQ')
    await db.query(
      'INSERT INTO "Faq" (question, answer, "order", published) VALUES ($1, $2, 9999, true)',
      [question, 'Тестовый ответ для a11y-сканирования.'],
    )
    await page.goto('/admin/faq')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('FAQ')
    const row = page.getByRole('listitem').filter({ hasText: question })
    await row.getByRole('button', { name: 'Удалить', exact: true }).click()
    const dialog = new ConfirmDialog(page, 'Удалить вопрос?')
    await expect(dialog.root).toBeVisible()
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expectNoA11yViolations(page, 'admin:faq:confirm-delete', A11Y_BASELINE)
    await page.keyboard.press('Escape')
  })
})
