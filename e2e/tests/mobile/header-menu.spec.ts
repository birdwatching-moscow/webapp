import { test, expect } from '../../fixtures'
import type { Page } from '@playwright/test'
import { SiteHeader } from '../../pages/SiteHeader'
import { STATIC_PUBLIC_PAGES } from '../../support/publicPages'

// e2e-p2 SC5, SC6: the phone menu (Galaxy S8, 360 px; e2e-p4-webkit SC4: also iPhone 13 in WebKit). These
// tests check what it does. Older iOS Safari ignored `overflow: hidden` on body for scrolling, so the lock is
// also checked by scrolling: a computed style alone proves nothing there.

const DESKTOP_VIEWPORT = { width: 1280, height: 800 }

const WHEEL_PX = 600

const EXPEDITIONS_H1 = STATIC_PUBLIC_PAGES.find((p) => p.path === '/expeditions')?.heading

const bodyOverflow = (page: Page) => page.evaluate(() => getComputedStyle(document.body).overflow)

/** Scrolls the wheel over the middle of the screen; returns how far the page moved. */
const wheelScroll = async (page: Page): Promise<number> => {
  const before = await page.evaluate(() => window.scrollY)
  const { width, height } = page.viewportSize()!
  await page.mouse.move(width / 2, height / 2)
  await page.mouse.wheel(0, WHEEL_PX)
  // A wheel scroll lands on a later frame; two frames let a scroll that is going to happen happen
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  return (await page.evaluate(() => window.scrollY)) - before
}

const openMenu = async (header: SiteHeader) => {
  await header.openMenuButton.click()
  await expect(header.closeMenuButton).toBeVisible()
}

test('the menu opens and closes by button, Escape and keyboard, and locks the page behind it', async ({ page, browserName, isMobile }) => {
  // Playwright has no wheel (and no touch scroll) in mobile WebKit: there the lock is checked by the
  // computed style only, and a real iPhone check stays manual (docs, E2E section)
  const canWheel = !(browserName === 'webkit' && isMobile)
  await page.goto('/')
  const header = new SiteHeader(page)

  await expect(header.openMenuButton).toBeVisible()
  await expect(header.desktopNav.getByRole('link', { name: 'Прогулки', exact: true })).toBeHidden()

  await openMenu(header)
  for (const label of [...SiteHeader.NAV_LABELS, 'Войти']) {
    await expect(header.overlayNav.getByRole('link', { name: label, exact: true }), label).toBeVisible()
  }
  expect(await bodyOverflow(page), 'the page behind the open menu must not scroll').toBe('hidden')
  if (canWheel) expect(await wheelScroll(page), 'a scroll with the menu open must not move the page').toBe(0)

  await header.closeMenuButton.click()
  await expect(header.closeMenuButton).toHaveCount(0)
  expect(await bodyOverflow(page)).not.toBe('hidden')
  if (canWheel) {
    await expect.poll(() => wheelScroll(page), { message: 'with the menu closed the page scrolls again' }).toBeGreaterThan(0)
    await page.evaluate(() => window.scrollTo(0, 0))
  }

  await openMenu(header)
  await page.keyboard.press('Escape')
  await expect(header.closeMenuButton).toHaveCount(0)

  await header.openMenuButton.focus()
  await page.keyboard.press('Enter')
  await expect(header.closeMenuButton).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(header.closeMenuButton).toHaveCount(0)
})

test('the menu holds the same links as the desktop header', async ({ page, browser, baseURL, httpCredentials }) => {
  await page.goto('/')
  const header = new SiteHeader(page)

  await openMenu(header)
  const overlayLinks = await SiteHeader.hrefs(header.overlayNav)

  // A fresh desktop window: resizing a mobile (isMobile) context need not give the desktop breakpoint
  const desktop = await browser.newContext({ baseURL, httpCredentials, viewport: DESKTOP_VIEWPORT })
  const desktopPage = await desktop.newPage()
  await desktopPage.goto('/')
  const desktopHeader = new SiteHeader(desktopPage)
  await expect(desktopHeader.desktopNav.getByRole('link', { name: 'Прогулки', exact: true })).toBeVisible()
  const desktopLinks = await SiteHeader.hrefs(desktopHeader.desktopNav)
  await desktop.close()

  expect(new Set(overlayLinks)).toEqual(new Set(desktopLinks))
})

test('a menu link navigates and closes the menu', async ({ page }) => {
  await page.goto('/')
  const header = new SiteHeader(page)

  await openMenu(header)
  await header.overlayNav.getByRole('link', { name: 'Экспедиции', exact: true }).click()

  await expect(page).toHaveURL((url) => url.pathname === '/expeditions')
  expect(EXPEDITIONS_H1).toBeDefined()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(EXPEDITIONS_H1 ?? '')
  await expect(header.closeMenuButton).toHaveCount(0)
})
