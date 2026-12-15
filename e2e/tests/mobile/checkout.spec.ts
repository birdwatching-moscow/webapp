import { test, expect } from '../../fixtures'
import type { Locator, Page } from '@playwright/test'
import { ADULT_TICKET, BUY_WALK } from '../../fixtures/seedData'
import { USER_STATE } from '../../support/authStates'

// e2e-p2 SC8: the walk checkout fits a 360 px screen. Nothing is paid: no /api/checkout request at all.

test.use({ storageState: USER_STATE })

/** Fully inside the screen horizontally. */
const expectWithinWidth = async (page: Page, locator: Locator, name: string) => {
  const box = await locator.boundingBox()
  const width = page.viewportSize()!.width
  expect(box, `${name} is rendered`).not.toBeNull()
  expect(box!.x, `${name} starts on screen`).toBeGreaterThanOrEqual(0)
  expect(box!.x + box!.width, `${name} ends on screen (${width}px)`).toBeLessThanOrEqual(width + 1)
}

/** Can be scrolled to, and a click there reaches it (nothing covers it). */
const expectReachable = async (locator: Locator, name: string) => {
  await locator.scrollIntoViewIfNeeded()
  await expect(locator, name).toBeInViewport()
  await locator.click({ trial: true })
}

test('the checkout form and modal are usable on a phone', async ({ page, walkPage, checkoutModal }) => {
  const checkoutCalls: string[] = []
  page.on('request', (req) => {
    if (new URL(req.url()).pathname === '/api/checkout') checkoutCalls.push(req.url())
  })

  await walkPage.goto(BUY_WALK.slug)
  await walkPage.buyButton.scrollIntoViewIfNeeded()

  const adultRow = walkPage.ticketRow(ADULT_TICKET)
  await expectWithinWidth(page, adultRow, 'the ticket row')
  await expectWithinWidth(page, adultRow.locator('button[aria-haspopup="listbox"]'), 'the quantity control')
  await expectWithinWidth(page, walkPage.buyButton, '«Купить»')

  await walkPage.setQuantity(ADULT_TICKET, 1)
  await expect(walkPage.total).toHaveText(/^1\s500\s₽$/)

  await walkPage.buyButton.click()
  const dialog = page.getByRole('dialog', { name: 'Оплата билетов' })
  await expect(dialog).toBeVisible()
  await expectWithinWidth(page, dialog, 'the dialog')
  await expectReachable(checkoutModal.total, 'the total')
  await expectReachable(checkoutModal.payButton, '«Оплатить»')
  const close = dialog.getByRole('button', { name: 'Закрыть', exact: true })
  await expectReachable(close, '«Закрыть»')

  await close.click()
  await expect(dialog).toBeHidden()
  expect(checkoutCalls).toEqual([])
})
