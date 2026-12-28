import { test, expect } from '../../fixtures'
import type { Page } from '@playwright/test'
import { USER_STATE } from '../../support/authStates'
import { WalkPage } from '../../pages/WalkPage'
import { CheckoutModal } from '../../pages/CheckoutModal'
import { ADULT_TICKET, BUY_WALK } from '../../fixtures/seedData'

// e2e-p4-a11y SC10: opening a dialog moves focus inside it; Tab never leaves it; Escape closes it;
// focus returns to the trigger. Focus return FAILS TODAY (Finding 3): fix via useFocusTrap per Decision 4.

/** Asserts focus stays inside the dialog for N Tab presses in both directions. */
async function assertFocusTrapped(page: Page, n = 10) {
  for (let i = 0; i < n; i++) {
    await page.keyboard.press('Tab')
    const inside = await page.evaluate(() => {
      const d = document.querySelector('[role="dialog"]')
      return d?.contains(document.activeElement) ?? false
    })
    expect(inside, `Tab press ${i + 1}: focus must stay inside dialog`).toBe(true)
  }
  for (let i = 0; i < n; i++) {
    await page.keyboard.press('Shift+Tab')
    const inside = await page.evaluate(() => {
      const d = document.querySelector('[role="dialog"]')
      return d?.contains(document.activeElement) ?? false
    })
    expect(inside, `Shift+Tab press ${i + 1}: focus must stay inside dialog`).toBe(true)
  }
}

test.describe('checkout modal', () => {
  test.use({ storageState: USER_STATE })

  test('opening moves focus inside the dialog', async ({ page }) => {
    const walkPage = new WalkPage(page)
    await walkPage.goto(BUY_WALK.slug)
    await walkPage.setQuantity(ADULT_TICKET, 1)
    await walkPage.buyButton.click()
    const modal = new CheckoutModal(page)
    await expect(modal.dialog).toBeVisible()
    const insideDialog = await page.evaluate(() => {
      const d = document.querySelector('[role="dialog"]')
      return d?.contains(document.activeElement) ?? false
    })
    expect(insideDialog, 'focus should be inside the dialog after opening').toBe(true)
  })

  test('Tab and Shift+Tab stay inside the dialog (10 presses each)', async ({ page }) => {
    const walkPage = new WalkPage(page)
    await walkPage.goto(BUY_WALK.slug)
    await walkPage.setQuantity(ADULT_TICKET, 1)
    await walkPage.buyButton.click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await assertFocusTrapped(page)
  })

  test('Escape closes the dialog', async ({ page }) => {
    const walkPage = new WalkPage(page)
    await walkPage.goto(BUY_WALK.slug)
    await walkPage.setQuantity(ADULT_TICKET, 1)
    await walkPage.buyButton.click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  test('focus returns to «Купить» after closing', async ({ page }) => {
    const walkPage = new WalkPage(page)
    await walkPage.goto(BUY_WALK.slug)
    await walkPage.setQuantity(ADULT_TICKET, 1)
    await walkPage.buyButton.click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(walkPage.buyButton).toBeFocused()
  })
})

test.describe('contact modal', () => {
  test('opening moves focus inside the dialog', async ({ page }) => {
    await page.goto('/private-consultations')
    const trigger = page.getByRole('button', { name: 'Оставить заявку', exact: true }).first()
    await trigger.click()
    await expect(page.getByRole('dialog')).toBeVisible()
    const insideDialog = await page.evaluate(() => {
      const d = document.querySelector('[role="dialog"]')
      return d?.contains(document.activeElement) ?? false
    })
    expect(insideDialog, 'focus should be inside the dialog after opening').toBe(true)
  })

  test('Tab and Shift+Tab stay inside the dialog (10 presses each)', async ({ page }) => {
    await page.goto('/private-consultations')
    await page.getByRole('button', { name: 'Оставить заявку', exact: true }).first().click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await assertFocusTrapped(page)
  })

  test('Escape closes the dialog', async ({ page }) => {
    await page.goto('/private-consultations')
    await page.getByRole('button', { name: 'Оставить заявку', exact: true }).first().click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  test('focus returns to the «Оставить заявку» trigger after closing', async ({ page }) => {
    await page.goto('/private-consultations')
    const trigger = page.getByRole('button', { name: 'Оставить заявку', exact: true }).first()
    await trigger.click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(trigger).toBeFocused()
  })
})
