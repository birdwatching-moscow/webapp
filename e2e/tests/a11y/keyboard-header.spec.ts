import { test, expect } from '../../fixtures'
import { SiteHeader } from '../../pages/SiteHeader'

// e2e-p4-a11y SC7: header Tab order is logo → nav links → Войти (desktop, guest).

test('page has exactly one banner and one contentinfo', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByRole('banner')).toHaveCount(1)
  await expect(page.getByRole('contentinfo')).toHaveCount(1)
})

test('Tab order through the header: logo → nav links → Войти', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

  // First Tab from body focuses the logo link
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'Birdwatching Moscow' }).first()).toBeFocused()

  // Nav links in order
  for (const label of SiteHeader.NAV_LABELS) {
    await page.keyboard.press('Tab')
    await expect(page.getByRole('banner').getByRole('link', { name: label, exact: true })).toBeFocused()
  }

  // «Войти» link
  await page.keyboard.press('Tab')
  await expect(page.getByRole('banner').getByRole('link', { name: 'Войти', exact: true })).toBeFocused()
})

test('Shift+Tab walks back through the header', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

  // Tab forward to «Войти»
  const totalTabs = 1 + SiteHeader.NAV_LABELS.length + 1
  for (let i = 0; i < totalTabs; i++) await page.keyboard.press('Tab')
  await expect(page.getByRole('banner').getByRole('link', { name: 'Войти', exact: true })).toBeFocused()

  // Shift+Tab back to last nav link
  await page.keyboard.press('Shift+Tab')
  await expect(
    page.getByRole('banner').getByRole('link', { name: SiteHeader.NAV_LABELS[SiteHeader.NAV_LABELS.length - 1], exact: true }),
  ).toBeFocused()
})

test('Enter on «Прогулки» navigates to /walks', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

  // Tab to logo, then to «Прогулки»
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('banner').getByRole('link', { name: 'Прогулки', exact: true })).toBeFocused()

  await page.keyboard.press('Enter')
  await expect(page).toHaveURL((url) => url.pathname === '/walks')
})
