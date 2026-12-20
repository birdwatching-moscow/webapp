import { test, expect } from '../../fixtures'
import { devices } from '@playwright/test'
import { SiteHeader } from '../../pages/SiteHeader'

// e2e-p4-a11y SC9: the phone menu has correct ARIA, moves focus into the overlay on open, traps
// Tab focus, and returns focus to «Открыть меню» on close.
// FAILS TODAY (Finding 1 from spec): phone menu has no aria-expanded, dialog role, focus move,
// trap or return. Fix: wire useFocusTrap into Header.tsx per Decision 4.

test.use({ ...devices['Galaxy S8'] })

test('«Открыть меню» has aria-expanded="false" when menu is closed', async ({ page }) => {
  const header = new SiteHeader(page)
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(header.openMenuButton).toHaveAttribute('aria-expanded', 'false')
})

test('«Открыть меню» has aria-expanded="true" and aria-controls when menu is open', async ({ page }) => {
  const header = new SiteHeader(page)
  await page.goto('/')
  await header.openMenuButton.click()
  await expect(header.closeMenuButton).toBeVisible()
  await expect(header.openMenuButton).toHaveAttribute('aria-expanded', 'true')
  const controls = await header.openMenuButton.getAttribute('aria-controls')
  expect(controls).toBeTruthy()
  if (controls) {
    await expect(page.locator(`#${controls}`)).toBeAttached()
  }
})

test('overlay is exposed as a dialog with an accessible name', async ({ page }) => {
  const header = new SiteHeader(page)
  await page.goto('/')
  await header.openMenuButton.click()
  await expect(page.getByRole('dialog')).toBeVisible()
  const name = await page.getByRole('dialog').getAttribute('aria-label')
    ?? await page.getByRole('dialog').getAttribute('aria-labelledby')
  expect(name, 'overlay dialog should have an accessible name').toBeTruthy()
})

test('opening the menu by Enter puts focus inside the overlay', async ({ page }) => {
  const header = new SiteHeader(page)
  await page.goto('/')
  await header.openMenuButton.focus()
  await page.keyboard.press('Enter')
  await expect(header.closeMenuButton).toBeVisible()
  // Focus must be inside the overlay, not on the button that opened it
  const isInsideOverlay = await page.evaluate(() => {
    const overlay = document.querySelector('[role="dialog"]')
    return overlay?.contains(document.activeElement) ?? false
  })
  expect(isInsideOverlay, 'focus should be inside the overlay after opening').toBe(true)
})

test('Tab stays inside the open overlay (10 presses)', async ({ page }) => {
  const header = new SiteHeader(page)
  await page.goto('/')
  await header.openMenuButton.click()
  await expect(header.closeMenuButton).toBeVisible()
  for (let i = 0; i < 10; i++) {
    await page.keyboard.press('Tab')
    const isInsideOverlay = await page.evaluate(() => {
      const overlay = document.querySelector('[role="dialog"]')
      return overlay?.contains(document.activeElement) ?? false
    })
    expect(isInsideOverlay, `Tab press ${i + 1}: focus should stay inside overlay`).toBe(true)
  }
})

test('Shift+Tab stays inside the open overlay (10 presses)', async ({ page }) => {
  const header = new SiteHeader(page)
  await page.goto('/')
  await header.openMenuButton.click()
  await expect(header.closeMenuButton).toBeVisible()
  for (let i = 0; i < 10; i++) {
    await page.keyboard.press('Shift+Tab')
    const isInsideOverlay = await page.evaluate(() => {
      const overlay = document.querySelector('[role="dialog"]')
      return overlay?.contains(document.activeElement) ?? false
    })
    expect(isInsideOverlay, `Shift+Tab press ${i + 1}: focus should stay inside overlay`).toBe(true)
  }
})

test('Escape closes the menu and returns focus to «Открыть меню»', async ({ page }) => {
  const header = new SiteHeader(page)
  await page.goto('/')
  await header.openMenuButton.click()
  await expect(header.closeMenuButton).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(header.closeMenuButton).toHaveCount(0)
  await expect(header.openMenuButton).toBeFocused()
})

test('«Закрыть меню» button closes the menu and returns focus to «Открыть меню»', async ({ page }) => {
  const header = new SiteHeader(page)
  await page.goto('/')
  await header.openMenuButton.click()
  await expect(header.closeMenuButton).toBeVisible()
  await header.closeMenuButton.click()
  await expect(header.closeMenuButton).toHaveCount(0)
  await expect(header.openMenuButton).toBeFocused()
})
