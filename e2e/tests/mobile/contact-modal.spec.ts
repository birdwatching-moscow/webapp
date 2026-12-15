import { test, expect } from '../../fixtures'
import type { Locator } from '@playwright/test'
import { ContactFormPage } from '../../pages/ContactFormPage'

// e2e-p2 SC9: the contact modal fits a 360 px screen. Nothing is submitted.

const expectReachable = async (locator: Locator, name: string) => {
  await locator.scrollIntoViewIfNeeded()
  await expect(locator, name).toBeInViewport()
  await locator.click({ trial: true })
}

test('the contact modal fits the screen and every field can be reached', async ({ page }) => {
  const sent: string[] = []
  page.on('request', (req) => {
    if (new URL(req.url()).pathname === '/api/requests') sent.push(req.url())
  })

  await page.goto('/private-consultations')
  await page.getByRole('button', { name: 'Оставить заявку', exact: true }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Оставить заявку' })
  await expect(dialog).toBeVisible()

  const box = await dialog.boundingBox()
  const width = page.viewportSize()!.width
  expect(box!.x).toBeGreaterThanOrEqual(0)
  expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1)

  const form = new ContactFormPage(dialog)
  await expectReachable(form.name, 'name')
  await expectReachable(form.email, 'email')
  await expectReachable(form.message, 'message')
  await expectReachable(form.consent, 'consent')
  await expectReachable(form.submitButton, '«Отправить»')

  // Two buttons are named «Закрыть»: the × in the title bar and the footer button; use the footer one
  await dialog.getByRole('button', { name: 'Закрыть', exact: true }).last().click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  expect(sent).toEqual([])
})
