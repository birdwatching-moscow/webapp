import { test, expect } from '../../fixtures'
import { devices } from '@playwright/test'
import { STATIC_PUBLIC_PAGES } from '../../support/publicPages'
import { BUY_WALK, SOLD_OUT_WALK, E2E_EXPEDITION } from '../../fixtures/seedData'
import { A11Y_BASELINE } from '../../support/a11yBaseline'
import { expectNoA11yViolations } from '../../support/a11y'

// e2e-p4-a11y SC3: all static public pages and detail pages are clean under axe WCAG 2.1 AA.

/** Scroll to the bottom so lazy images are loaded before axe runs. */
async function scrollAndScan(page: Parameters<typeof expectNoA11yViolations>[0], key: string) {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await expectNoA11yViolations(page, key, A11Y_BASELINE)
}

for (const { path, heading } of STATIC_PUBLIC_PAGES) {
  const key = path === '/' ? 'home' : path.slice(1)

  test(`${path} is clean`, async ({ page }) => {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading)
    await scrollAndScan(page, key)
  })
}

test('/walks/e2e-buy-walk is clean', async ({ page }) => {
  await page.goto(`/walks/${BUY_WALK.slug}`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(BUY_WALK.title)
  await scrollAndScan(page, 'walk:buy-walk')
})

test('/walks/e2e-sold-out-walk is clean', async ({ page }) => {
  await page.goto(`/walks/${SOLD_OUT_WALK.slug}`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(SOLD_OUT_WALK.title)
  await scrollAndScan(page, 'walk:sold-out-walk')
})

test('/expeditions/e2e-expedition is clean', async ({ page }) => {
  await page.goto(`/expeditions/${E2E_EXPEDITION.slug}`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(E2E_EXPEDITION.title)
  await scrollAndScan(page, 'expedition')
})

test('/birdid is clean', async ({ page }) => {
  await page.goto('/birdid')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await scrollAndScan(page, 'birdid')
})

// defaultBrowserType forces a new worker, which use() refuses inside a describe; the project is already Chromium.
const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } = devices['Galaxy S8']
const GALAXY_S8 = { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch }

test.describe('mobile scans (Galaxy S8)', () => {
  test.use(GALAXY_S8)

  test('home is clean on mobile', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await scrollAndScan(page, 'home:mobile')
  })

  test('/walks/e2e-buy-walk is clean on mobile', async ({ page }) => {
    await page.goto(`/walks/${BUY_WALK.slug}`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(BUY_WALK.title)
    await scrollAndScan(page, 'walk:buy-walk:mobile')
  })

  test('/private-consultations is clean on mobile', async ({ page }) => {
    await page.goto('/private-consultations')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await scrollAndScan(page, 'private-consultations:mobile')
  })
})
