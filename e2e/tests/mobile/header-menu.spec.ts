import { test, expect } from '../../fixtures'
import type { Page } from '@playwright/test'
import { SiteHeader } from '../../pages/SiteHeader'

// e2e-p2 SC5, SC6: the phone menu (Galaxy S8, 360 px). The menu has no aria-expanded or dialog role
// (an a11y finding, not asserted); these tests check what it does.

const DESKTOP_VIEWPORT = { width: 1280, height: 800 }

const bodyOverflow = (page: Page) => page.evaluate(() => getComputedStyle(document.body).overflow)

const openMenu = async (header: SiteHeader) => {
  await header.openMenuButton.click()
  await expect(header.closeMenuButton).toBeVisible()
}

test('the menu opens and closes by button, Escape and keyboard, and locks the page behind it', async ({ page }) => {
  await page.goto('/')
  const header = new SiteHeader(page)

  await expect(header.openMenuButton).toBeVisible()
  await expect(header.desktopNav.getByRole('link', { name: 'Прогулки', exact: true })).toBeHidden()

  await openMenu(header)
  for (const label of [...SiteHeader.NAV_LABELS, 'Войти']) {
    await expect(header.overlayNav.getByRole('link', { name: label, exact: true }), label).toBeVisible()
  }
  expect(await bodyOverflow(page), 'the page behind the open menu must not scroll').toBe('hidden')

  await header.closeMenuButton.click()
  await expect(header.closeMenuButton).toHaveCount(0)
  expect(await bodyOverflow(page)).not.toBe('hidden')

  await openMenu(header)
  await page.keyboard.press('Escape')
  await expect(header.closeMenuButton).toHaveCount(0)

  await header.openMenuButton.focus()
  await page.keyboard.press('Enter')
  await expect(header.closeMenuButton).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(header.closeMenuButton).toHaveCount(0)
})

test('the menu holds the same links as the desktop header', async ({ page }) => {
  await page.goto('/')
  const header = new SiteHeader(page)

  await openMenu(header)
  const overlayLinks = await SiteHeader.hrefs(header.overlayNav)

  await page.setViewportSize(DESKTOP_VIEWPORT)
  await expect(header.desktopNav.getByRole('link', { name: 'Прогулки', exact: true })).toBeVisible()
  const desktopLinks = await SiteHeader.hrefs(header.desktopNav)

  expect(new Set(overlayLinks)).toEqual(new Set(desktopLinks))
})

test('a menu link navigates and closes the menu', async ({ page }) => {
  await page.goto('/')
  const header = new SiteHeader(page)

  await openMenu(header)
  await header.overlayNav.getByRole('link', { name: 'Экспедиции', exact: true }).click()

  await expect(page).toHaveURL((url) => url.pathname === '/expeditions')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Экспедиции')
  await expect(header.closeMenuButton).toHaveCount(0)
})
