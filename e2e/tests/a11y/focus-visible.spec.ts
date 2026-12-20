import { test, expect } from '../../fixtures'
import type { Locator } from '@playwright/test'
import { ADMIN_STATE, USER_STATE } from '../../support/authStates'
import { WalkPage } from '../../pages/WalkPage'
import { SiteHeader } from '../../pages/SiteHeader'
import { LoginPage } from '../../pages/LoginPage'
import { uniqueEmail } from '../../support/isolation'
import { ADULT_TICKET, BUY_WALK } from '../../fixtures/seedData'

// e2e-p4-a11y SC8: after keyboard focus, each listed control shows a visible focus indicator.

const FOCUS_STYLE_PROPS = ['outlineStyle', 'outlineWidth', 'outlineColor', 'boxShadow', 'borderColor', 'borderWidth'] as const

async function focusStyle(locator: Locator): Promise<Record<string, string>> {
  return locator.evaluate(async (el, props) => {
    // Border colour transitions would otherwise be read mid-way, making focused and blurred look alike.
    await Promise.all(el.getAnimations().map((a) => a.finished))
    const s = getComputedStyle(el)
    return Object.fromEntries(props.map((p) => [p, s[p as keyof CSSStyleDeclaration] as string]))
  }, [...FOCUS_STYLE_PROPS])
}

/**
 * Focuses the control by keyboard (Shift+Tab away, Tab back, so :focus-visible applies as for a keyboard user)
 * and checks that its outline, box-shadow or border differs from its unfocused look.
 */
async function assertFocusIndicator(locator: Locator, description: string) {
  const page = locator.page()
  await locator.focus()
  await page.keyboard.press('Shift+Tab')
  const blurred = await focusStyle(locator)
  await page.keyboard.press('Tab')
  await expect(locator, `${description} should be reachable by Tab`).toBeFocused()
  const focused = await focusStyle(locator)
  const hasOutline = focused.outlineStyle !== 'none' && parseFloat(focused.outlineWidth) > 0
  const changed = FOCUS_STYLE_PROPS.filter((p) => p.startsWith('outline') ? hasOutline : focused[p] !== blurred[p])
  expect(changed, `${description} should have a visible focus indicator`).not.toHaveLength(0)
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
    const link = page.getByRole('banner').getByRole('link', { name: label, exact: true })
    await assertFocusIndicator(link, `nav link «${label}»`)
  }

  // «Войти»
  await page.keyboard.press('Tab')
  const войти = page.getByRole('banner').getByRole('link', { name: 'Войти', exact: true })
  await assertFocusIndicator(войти, '«Войти» link')
})

test('/login email input has a visible focus indicator', async ({ page }) => {
  await page.goto('/login')
  const email = page.getByRole('textbox').first()
  await assertFocusIndicator(email, '/login email input')
})

test('OTP code box has a visible focus indicator', async ({ page }) => {
  // A fresh email goes through «Регистрация»: no seeded email gets a second code request in the run.
  const login = new LoginPage(page)
  await login.goto()
  await login.submitEmail(uniqueEmail('a11y-focus'))
  await login.nameInput.fill('E2E A11y')
  await login.requestCodeButton.click()
  await expect(login.code.heading).toHaveText('Введите код')
  await assertFocusIndicator(login.code.digit(1), 'OTP code box')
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
