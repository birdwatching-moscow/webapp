import { test, expect } from '../../fixtures'
import { P3_STALE_SUPERADMIN, P3_USER_REFUSAL } from '../../fixtures/seedData'
import { GUEST_STATE, USER_STATE } from '../../support/authStates'
import { restoreUser, roleChanges, setUserRole, userState } from '../../support/adminDb'
import { mintSessionCookie } from '../../support/sessionCookie'

// e2e-p3 SC12: the server refuses what the UI would not offer. A refused server action ends in an
// error page (Finding 3), so the outcome is read from the database, never from the screen.

const FAQ_API = '/api/admin/faq'
const UPLOAD_API = '/api/admin/upload?folder=walks'

test.beforeEach(async ({ db }) => {
  await restoreUser(db, P3_USER_REFUSAL)
  await restoreUser(db, P3_STALE_SUPERADMIN)
})

test('a SUPERADMIN demoted mid-session cannot change a role from the page still open', async ({ browser, baseURL, db }) => {
  const context = await browser.newContext({ baseURL })
  await context.addCookies([
    await mintSessionCookie({ user: P3_STALE_SUPERADMIN, sessionVersion: 0, baseURL: baseURL!, secret: process.env.AUTH_SECRET! }),
  ])
  const page = await context.newPage()
  await page.goto(`/admin/users?q=${encodeURIComponent('e2e-p3-refusal')}`)
  const select = page.getByRole('row').filter({ hasText: P3_USER_REFUSAL.email }).locator('select[name="newRole"]')
  await expect(select).toBeVisible()

  await setUserRole(db, P3_STALE_SUPERADMIN.id, 'ADMIN')

  await select.selectOption('ADMIN')
  const action = page.waitForResponse((res) => res.request().method() === 'POST' && new URL(res.url()).pathname === '/admin/users')
  await page.getByRole('dialog', { name: 'Изменить роль?' }).getByRole('button', { name: 'Изменить', exact: true }).click()
  await action

  expect((await userState(db, P3_USER_REFUSAL.id)).role).toBe('USER')
  expect(await roleChanges(db, P3_USER_REFUSAL.id)).toEqual([])
  await context.close()
})

test.describe('admin APIs', () => {
  const contextFor = async (playwright: import('@playwright/test').PlaywrightWorkerArgs['playwright'], baseURL: string, storageState: string | typeof GUEST_STATE) =>
    playwright.request.newContext({ baseURL, storageState })

  test('the FAQ API answers 401 to a guest, 403 to a user, 200 to an admin', async ({ playwright, baseURL, request }) => {
    const guest = await contextFor(playwright, baseURL!, GUEST_STATE)
    const user = await contextFor(playwright, baseURL!, USER_STATE)

    for (const [who, ctx, status] of [['guest', guest, 401], ['user', user, 403]] as const) {
      const list = await ctx.get(FAQ_API)
      expect(list.status(), `${who} GET`).toBe(status)
      expect(await list.json(), `${who} GET`).toHaveProperty('error')
      const create = await ctx.post(FAQ_API, { data: { question: 'Q', answer: 'A' } })
      expect(create.status(), `${who} POST`).toBe(status)
    }
    expect((await request.get(FAQ_API)).status(), 'admin GET').toBe(200)

    const invalid = await request.post(FAQ_API, { data: { question: '', answer: '' } })
    expect(invalid.status()).toBe(400)
    const body = await invalid.json()
    expect(body).toHaveProperty('error')
    expect(body).toHaveProperty('issues')

    await guest.dispose()
    await user.dispose()
  })

  test('the upload API refuses a user, and an admin without a file, before storage is touched', async ({ playwright, baseURL, request }) => {
    const user = await contextFor(playwright, baseURL!, USER_STATE)

    const refused = await user.post(UPLOAD_API, { multipart: { other: 'x' } })
    expect(refused.status()).toBe(401)

    const noFile = await request.post(UPLOAD_API, { multipart: { other: 'x' } })
    expect(noFile.status()).toBe(400)
    expect(await noFile.json()).toMatchObject({ error: 'file required' })

    await user.dispose()
  })
})
