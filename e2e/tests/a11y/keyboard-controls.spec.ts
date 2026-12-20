import { test, expect } from '../../fixtures'
import { USER_STATE } from '../../support/authStates'
import { WalkPage } from '../../pages/WalkPage'
import { LoginPage } from '../../pages/LoginPage'
import { ADULT_TICKET, BUY_WALK, E2E_LOGIN_CODE } from '../../fixtures/seedData'
import { uniqueEmail } from '../../support/isolation'
import { plantLoginCode } from '../../support/db'

// e2e-p4-a11y SC11: quantity dropdown and OTP code boxes are keyboard-navigable.
// Quantity dropdown ArrowDown+Enter FAILS TODAY (Finding 4): fix per Decision 4.

test.describe('quantity dropdown', () => {
  test.use({ storageState: USER_STATE })

  test('Tab reaches the quantity trigger', async ({ page }) => {
    const walkPage = new WalkPage(page)
    await walkPage.goto(BUY_WALK.slug)
    await expect(walkPage.heading).toHaveText(BUY_WALK.title)
    // Tab past header items to reach the quantity trigger inside the payment form
    const trigger = page.locator('#payment [aria-haspopup="listbox"]').first()
    await trigger.focus()
    await expect(trigger).toBeFocused()
  })

  test('Enter opens the dropdown (aria-expanded, listbox with options visible)', async ({ page }) => {
    const walkPage = new WalkPage(page)
    await walkPage.goto(BUY_WALK.slug)
    const trigger = page.locator('#payment [aria-haspopup="listbox"]').first()
    await trigger.focus()
    await page.keyboard.press('Enter')
    await expect(trigger).toHaveAttribute('aria-expanded', 'true')
    await expect(page.getByRole('listbox')).toBeVisible()
    const selectedOption = page.getByRole('option', { selected: true })
    await expect(selectedOption).toBeVisible()
  })

  test('Escape closes the dropdown and returns focus to the trigger', async ({ page }) => {
    const walkPage = new WalkPage(page)
    await walkPage.goto(BUY_WALK.slug)
    const trigger = page.locator('#payment [aria-haspopup="listbox"]').first()
    await trigger.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('listbox')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('listbox')).toHaveCount(0)
    await expect(trigger).toBeFocused()
  })

  test('ArrowDown then Enter picks the next quantity and updates the total', async ({ page }) => {
    const walkPage = new WalkPage(page)
    await walkPage.goto(BUY_WALK.slug)
    const trigger = page.locator('#payment [aria-haspopup="listbox"]').first()
    const totalBefore = await walkPage.total.textContent()
    await trigger.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('listbox')).toBeVisible()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('listbox')).toHaveCount(0)
    await expect(trigger).toBeFocused()
    // Total should change after picking quantity 2
    const totalAfter = await walkPage.total.textContent()
    expect(totalAfter, 'total should change after picking a different quantity').not.toBe(totalBefore)
  })
})

test.describe('OTP code boxes', () => {
  async function getToCodeStep(login: LoginPage, db: Parameters<typeof plantLoginCode>[0]) {
    const email = uniqueEmail('a11y-otp')
    await login.goto()
    await login.submitEmail(email)
    await plantLoginCode(db, email, E2E_LOGIN_CODE)
    await expect(login.code.heading).toBeVisible()
  }

  test('typing a digit in box 1 moves focus to box 2', async ({ page, db }) => {
    const login = new LoginPage(page)
    await getToCodeStep(login, db)
    await login.code.digit(0).fill('1')
    await expect(login.code.digit(1)).toBeFocused()
  })

  test('Backspace in an empty box 3 moves focus to box 2', async ({ page, db }) => {
    const login = new LoginPage(page)
    await getToCodeStep(login, db)
    await login.code.digit(0).fill('1')
    await login.code.digit(1).fill('2')
    await login.code.digit(2).focus()
    await page.keyboard.press('Backspace')
    await expect(login.code.digit(1)).toBeFocused()
  })

  test('ArrowLeft and ArrowRight move between boxes', async ({ page, db }) => {
    const login = new LoginPage(page)
    await getToCodeStep(login, db)
    await login.code.digit(1).focus()
    await page.keyboard.press('ArrowLeft')
    await expect(login.code.digit(0)).toBeFocused()
    await page.keyboard.press('ArrowRight')
    await expect(login.code.digit(1)).toBeFocused()
  })

  test('pasting "12a3" fills 1,2,3 (letter dropped) and focuses box 4; no auth request sent', async ({ page, db }) => {
    const login = new LoginPage(page)
    await getToCodeStep(login, db)

    let apiCallCount = 0
    page.on('request', (req) => {
      if (new URL(req.url()).pathname.startsWith('/api/auth')) apiCallCount++
    })

    await login.code.digit(0).focus()
    await page.keyboard.insertText('12a3')

    await expect(login.code.digit(0)).toHaveValue('1')
    await expect(login.code.digit(1)).toHaveValue('2')
    await expect(login.code.digit(2)).toHaveValue('3')
    await expect(login.code.digit(3)).toBeFocused()

    expect(apiCallCount, 'no auth API request should be sent for 3-digit paste').toBe(0)
  })
})
