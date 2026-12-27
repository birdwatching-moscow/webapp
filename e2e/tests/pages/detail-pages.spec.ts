import { test, expect } from '../../fixtures'
import { BUY_WALK, E2E_BIRDID, E2E_EXPEDITION, SOLD_OUT_WALK } from '../../fixtures/seedData'

// e2e-p2 SC3: the pages that need data render from the seed, with no browser errors.

test(`the walk page shows the walk and its checkout`, async ({ page, health }) => {
  const res = await page.goto(`/walks/${BUY_WALK.slug}`)

  expect(res?.status()).toBe(200)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(BUY_WALK.title)
  await expect(page.getByRole('heading', { name: 'Оплата', exact: true })).toBeVisible()
  await expect(page.locator('#payment').getByRole('button', { name: 'Купить', exact: true })).toBeVisible()

  await health.settle()
  expect(health.problems()).toEqual([])
})

test('a sold-out walk page offers no way to buy', async ({ page, health }) => {
  const res = await page.goto(`/walks/${SOLD_OUT_WALK.slug}`)

  expect(res?.status()).toBe(200)
  await expect(page.getByText('Билеты закончились', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Купить', exact: true })).toHaveCount(0)

  await health.settle()
  expect(health.problems()).toEqual([])
})

test('the expedition page renders', async ({ page, health }) => {
  const res = await page.goto(`/expeditions/${E2E_EXPEDITION.slug}`)

  expect(res?.status()).toBe(200)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(E2E_EXPEDITION.title)

  await health.settle()
  expect(health.problems()).toEqual([])
})

test('the BirdID page renders', async ({ page, health }) => {
  const res = await page.goto('/birdid')

  expect(res?.status()).toBe(200)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('BirdID — курс по определению птиц')
  await expect(page.getByText(E2E_BIRDID.title).first()).toBeVisible()

  await health.settle()
  expect(health.problems()).toEqual([])
})

test('list cards lead to their detail pages', async ({ page }) => {
  await page.goto('/walks')
  await page.locator(`a[href="/walks/${BUY_WALK.slug}"]`).first().click()
  await expect(page).toHaveURL((url) => url.pathname === `/walks/${BUY_WALK.slug}`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(BUY_WALK.title)

  await page.goto('/expeditions')
  await page.locator(`a[href="/expeditions/${E2E_EXPEDITION.slug}"]`).first().click()
  await expect(page).toHaveURL((url) => url.pathname === `/expeditions/${E2E_EXPEDITION.slug}`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(E2E_EXPEDITION.title)
})
