import { test, expect } from '../../fixtures'
import type { Locator } from '@playwright/test'
import { devices } from '@playwright/test'
import { ADMIN_STATE, USER_STATE } from '../../support/authStates'
import { WalkPage } from '../../pages/WalkPage'
import { SiteHeader } from '../../pages/SiteHeader'
import { ADULT_TICKET, BUY_WALK } from '../../fixtures/seedData'

// e2e-p4-a11y SC8: after keyboard focus, each listed control shows a visible focus indicator.

/** Checks that the focused element has a visible focus indicator (outline or box-shadow). */
async function assertFocusIndicator(locator: Locator, description: string) {
  const hasFocusIndicator = await locator.evaluate((el: Element) => {
    const s = getComputedStyle(el)
    const outlineOk = s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0
    const shadowOk = s.boxShadow !== 'none' && s.boxShadow !== ''
    return outlineOk || shadowOk
  })
  expect(hasFocusIndicator, `${description} should have a visible focus indicator`).toBe(true)
}

test('header links have visible focus indicators', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

  // Logo link
  await page.keyboard.press('Tab')
  const logo = page.getByRole('link', { name: 'Birdwatching Moscow' }).first()
  await expect(logo).toBeFocused()
  await assertFocusIndicator(logo, 'logo link')

  // Nav links
  for (const label of SiteHeader.NAV_LABELS) {
    await page.keyboard.press('Tab')
    const link = page.getByRole('link', { name: label, exact: true })
    await assertFocusIndicator(link, `nav link «${label}»`)
  }

  // «Войти»
  await page.keyboard.press('Tab')
  const войти = page.getByRole('link', { name: 'Войти', exact: true })
  await assertFocusIndicator(войти, '«Войти» link')
})

test('/login email input has a visible focus indicator', async ({ page }) => {
  await page.goto('/login')
  const email = page.getByRole('textbox').first()
  await email.focus()
  await assertFocusIndicator(email, '/login email input')
})

test('OTP code box has a visible focus indicator', async ({ page }) => {
  await page.goto('/login')
  const login = page.getByRole('textbox').first()
  await login.fill('e2e-login@example.test')
  await page.getByRole('button').filter({ hasText: /код/i }).first().click()
  const codeBox = page.getByRole('group', { name: 'Код подтверждения' }).getByRole('textbox').first()
  await expect(codeBox).toBeVisible()
  await codeBox.focus()
  await assertFocusIndicator(codeBox, 'OTP code box')
})

test.describe('cookie banner focus (cookieConsent: unset)', () => {
  test.use({ cookieConsent: 'unset' })

  test('cookie banner buttons have visible focus indicators', async ({ page }) => {
    await page.goto('/')
    const accept = page.getByRole('button', { name: 'Принять', exact: true })
    await expect(accept).toBeVisible()
    await accept.focus()
    await assertFocusIndicator(accept, '«Принять» button')
    const reject = page.getByRole('button', { name: 'Отказаться', exact: true })
    await reject.focus()
    await assertFocusIndicator(reject, '«Отказаться» button')
  })
})

test.describe('buyer state', () => {
  test.use({ storageState: USER_STATE })

  test('«Купить» button has a visible focus indicator', async ({ page }) => {
    const walkPage = new WalkPage(page)
    await walkPage.goto(BUY_WALK.slug)
    await expect(walkPage.heading).toHaveText(BUY_WALK.title)
    await walkPage.buyButton.focus()
    await assertFocusIndicator(walkPage.buyButton, '«Купить» button')
  })

  test('quantity trigger has a visible focus indicator', async ({ page }) => {
    const walkPage = new WalkPage(page)
    await walkPage.goto(BUY_WALK.slug)
    await expect(walkPage.heading).toHaveText(BUY_WALK.title)
    const trigger = page.locator('[aria-haspopup="listbox"]').first()
    await trigger.focus()
    await assertFocusIndicator(trigger, 'quantity trigger')
  })

  test('dialog close button has a visible focus indicator', async ({ page }) => {
    const walkPage = new WalkPage(page)
    await walkPage.goto(BUY_WALK.slug)
    await walkPage.setQuantity(ADULT_TICKET, 1)
    await walkPage.buyButton.click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    const closeButton = dialog.getByRole('button', { name: /закр/i })
    await closeButton.focus()
    await assertFocusIndicator(closeButton, 'dialog close button')
  })
})

test.describe('admin state', () => {
  test.use({ storageState: ADMIN_STATE })

  test('admin sidebar first link has a visible focus indicator', async ({ page }) => {
    await page.goto('/admin/walks')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Прогулки')
    const sidebarNav = page.getByRole('navigation').first()
    const firstLink = sidebarNav.getByRole('link').first()
    await firstLink.focus()
    await assertFocusIndicator(firstLink, 'admin sidebar first link')
  })
})
