import { test, expect } from '../../fixtures'
import { ADMIN_STATE } from '../../support/authStates'
import { BUY_WALK, E2E_EXPEDITION } from '../../fixtures/seedData'
import { A11Y_BASELINE } from '../../support/a11yBaseline'
import { expectNoA11yViolations } from '../../support/a11y'
import { AdminWalkForm } from '../../pages/AdminWalkForm'
import { AdminExpeditionForm } from '../../pages/AdminExpeditionForm'

// e2e-p4-a11y SC6: admin list pages, new-entry forms and seeded edit forms are clean under axe.
// Unlabeled admin form fields are expected to dominate the red-phase result (Decision 2 baseline).

test.use({ storageState: ADMIN_STATE })

const LIST_PAGES: { path: string; heading: string; key: string }[] = [
  { path: '/admin/walks', heading: 'Прогулки', key: 'admin:walks' },
  { path: '/admin/orders', heading: 'Покупки', key: 'admin:orders' },
  // Filtered to one seeded USER: admin-edit changes roles and the list is newest-first, so row positions drift.
  { path: '/admin/users?q=e2e-buyer@example.test', heading: 'Пользователи', key: 'admin:users' },
  { path: '/admin/requests', heading: 'Заявки', key: 'admin:requests' },
  { path: '/admin/expeditions', heading: 'Экспедиции', key: 'admin:expeditions' },
  { path: '/admin/faq', heading: 'FAQ', key: 'admin:faq' },
  { path: '/admin/team', heading: 'Команда', key: 'admin:team' },
  { path: '/admin/alerts', heading: 'Алерты', key: 'admin:alerts' },
]

for (const { path, heading, key } of LIST_PAGES) {
  test(`${path} is clean`, async ({ page }) => {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expectNoA11yViolations(page, key, A11Y_BASELINE)
  })
}

const NEW_PAGES: { path: string; key: string }[] = [
  { path: '/admin/walks/new', key: 'admin:walks:new' },
  { path: '/admin/expeditions/new', key: 'admin:expeditions:new' },
  { path: '/admin/faq/new', key: 'admin:faq:new' },
  { path: '/admin/team/new', key: 'admin:team:new' },
]

for (const { path, key } of NEW_PAGES) {
  test(`${path} is clean`, async ({ page }) => {
    const res = await page.goto(path)
    expect(res?.status()).toBe(200)
    // Walk and expedition forms have no h1; wait for hydration like the admin-edit page objects do.
    await page.waitForLoadState('networkidle')
    await expect(page.getByRole('main')).toBeVisible()
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expectNoA11yViolations(page, key, A11Y_BASELINE)
  })
}

test('admin walk edit page (first tab) is clean', async ({ page }) => {
  await new AdminWalkForm(page).goto(BUY_WALK.id)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expectNoA11yViolations(page, 'admin:walks:edit', A11Y_BASELINE)
})

test('admin expedition edit page (first tab) is clean', async ({ page }) => {
  await new AdminExpeditionForm(page).goto(E2E_EXPEDITION.id)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expectNoA11yViolations(page, 'admin:expeditions:edit', A11Y_BASELINE)
})
