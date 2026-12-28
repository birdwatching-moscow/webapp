import { test, expect } from '../../fixtures'
import { CookieBanner } from '../../pages/CookieBanner'

// e2e-p2 SC10, SC11: the banner shows until a choice is made, and remembers it (localStorage only).

test.use({ cookieConsent: 'unset' })

test('shows on a first visit; «Принять» hides it for good', async ({ page }) => {
  await page.goto('/')
  const banner = new CookieBanner(page)

  await expect(banner.text).toBeVisible()
  await expect(banner.acceptButton).toBeVisible()
  await expect(banner.rejectButton).toBeVisible()
  expect(await banner.stored()).toBeNull()

  // e2e-p4-webkit SC3: nothing covers the button (on a phone the banner sits over the lower screen)
  await banner.acceptButton.click({ trial: true })
  await banner.acceptButton.click()
  await expect(banner.text).toBeHidden()
  expect(await banner.stored()).toBe('accepted')

  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(banner.text).toBeHidden()

  await page.goto('/walks')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(banner.text).toBeHidden()
})

test('«Отказаться» hides it for good too', async ({ page }) => {
  await page.goto('/')
  const banner = new CookieBanner(page)

  await banner.rejectButton.click({ trial: true })
  await banner.rejectButton.click()
  await expect(banner.text).toBeHidden()
  expect(await banner.stored()).toBe('rejected')

  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(banner.text).toBeHidden()
})

for (const choice of ['accepted', 'rejected']) {
  test(`never appears when the choice «${choice}» is already stored, and returns once it is removed`, async ({ page }) => {
    await page.addInitScript(
      ([key, value]) => {
        // Only on the first load: the test removes the key later and reloads
        if (!sessionStorage.getItem('e2e-consent-set')) {
          localStorage.setItem(key, value)
          sessionStorage.setItem('e2e-consent-set', '1')
        }
      },
      [CookieBanner.STORAGE_KEY, choice],
    )
    await page.goto('/')
    const banner = new CookieBanner(page)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(banner.text).toBeHidden()

    await banner.clear()
    await page.reload()
    await expect(banner.text).toBeVisible()
  })
}

test('links to the privacy policy, which exists', async ({ page, request }) => {
  await page.goto('/')
  const banner = new CookieBanner(page)

  await expect(banner.policyLink).toHaveAttribute('href', '/oferta')
  expect((await request.get('/oferta')).status()).toBe(200)
})
