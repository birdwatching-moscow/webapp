import { test, expect } from '../../fixtures'
import { BUY_WALK, E2E_EXPEDITION, E2E_GUIDE_NAME, E2E_USER } from '../../fixtures/seedData'

// e2e-p1 SC14: every main admin page renders for an ADMIN. Read-only: no test clicks anything that
// changes data. Outcomes are checked in the browser: /admin redirects from inside a loading boundary,
// so a plain request can see 200 instead of a redirect.

const PAGES: { path: string; heading: string; seededRow?: { query: string; text: string } }[] = [
  { path: '/admin/walks', heading: 'Прогулки', seededRow: { query: '?tab=all&q=E2E', text: BUY_WALK.title } },
  { path: '/admin/orders', heading: 'Покупки' },
  { path: '/admin/users', heading: 'Пользователи', seededRow: { query: '?q=e2e-buyer', text: E2E_USER.email } },
  { path: '/admin/requests', heading: 'Заявки' },
  { path: '/admin/expeditions', heading: 'Экспедиции', seededRow: { query: '?tab=all&q=E2E', text: E2E_EXPEDITION.title } },
  { path: '/admin/faq', heading: 'FAQ' },
  { path: '/admin/team', heading: 'Команда', seededRow: { query: '', text: E2E_GUIDE_NAME } },
  { path: '/admin/alerts', heading: 'Алерты' },
]

test('/admin opens the walks list', async ({ page, adminPage }) => {
  await adminPage.goto('/admin')

  await expect(page).toHaveURL((url) => url.pathname === '/admin/walks')
  await expect(adminPage.heading).toHaveText('Прогулки')
})

for (const { path, heading, seededRow } of PAGES) {
  test(`${path} renders`, async ({ adminPage }) => {
    const res = await adminPage.goto(path)

    expect(res?.status()).toBe(200)
    await expect(adminPage.heading).toHaveText(heading)
    await expect(adminPage.brand).toBeVisible()
    await expect(adminPage.errorBoundary).toHaveCount(0)
  })

  if (seededRow) {
    test(`${path} lists the seeded data`, async ({ adminPage }) => {
      await adminPage.goto(`${path}${seededRow.query}`)

      await expect(adminPage.main.getByText(seededRow.text, { exact: true }).first()).toBeVisible()
      await expect(adminPage.errorBoundary).toHaveCount(0)
    })
  }
}

test('an ADMIN sees the alert recipients read-only', async ({ page, adminPage }) => {
  await adminPage.goto('/admin/alerts')

  await expect(page.getByText('Изменять список может только суперадминистратор.')).toBeVisible()
})
