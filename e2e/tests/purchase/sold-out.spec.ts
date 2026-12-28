import { test, expect } from '../../fixtures'
import { SOLD_OUT_WALK } from '../../fixtures/seedData'

// SC5: the seeded walk's only seat belongs to E2E_USER2.

test('a sold-out walk says so and offers no way to buy', async ({ walkPage }) => {
  const res = await walkPage.goto(SOLD_OUT_WALK.slug)
  expect(res?.status()).toBe(200)

  await expect(walkPage.heading).toHaveText(SOLD_OUT_WALK.title)
  await expect(walkPage.soldOutBanner).toBeVisible()
  await expect(walkPage.soldOutText).toBeVisible()
  expect(await walkPage.spotsLeft()).toBe(0)
  await expect(walkPage.buyButton).toHaveCount(0)
  await expect(walkPage.heroBuyLink).toHaveCount(0)
})
