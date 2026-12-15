import { test, expect } from '../../fixtures'
import { LEGACY_REDIRECTS, STATIC_PUBLIC_PAGES } from '../../support/publicPages'

// e2e-p2 SC1, SC2: every static public page renders without browser errors. Also runs on staging after
// each deploy: no data, no login. Third parties are answered locally (health fixture), never reached.

const HTTP_PERMANENT_REDIRECT = 308

for (const { path, heading } of STATIC_PUBLIC_PAGES) {
  test(`${path} renders «${heading}» with no browser errors`, async ({ page, health }) => {
    const res = await page.goto(path)

    expect(res?.status()).toBe(200)
    // Some pages keep a second h1 hidden by CSS (mobile/desktop headers): only the visible one counts
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading)

    await health.settle()
    expect(health.problems(), 'console errors, page errors or unexpected third-party requests').toEqual([])
  })
}

test('the home page embeds the podcast player without reaching its host', async ({ page, health }) => {
  await page.goto('/')
  await health.settle()

  await expect(page.locator('iframe[src*="music.yandex.ru"], iframe[src*="podcasts.apple.com"]')).toHaveCount(1)
  expect(health.problems()).toEqual([])
})

for (const { from, to } of LEGACY_REDIRECTS) {
  test(`${from} permanently redirects to ${to}`, async ({ request, baseURL }) => {
    const res = await request.get(from, { maxRedirects: 0 })

    expect(res.status()).toBe(HTTP_PERMANENT_REDIRECT)
    expect(new URL(res.headers()['location'], baseURL).pathname).toBe(to)
    expect((await request.get(to)).status()).toBe(200)
  })
}
