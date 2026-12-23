import { test, expect } from '../../fixtures'
import { AdminWalkForm } from '../../pages/AdminWalkForm'
import { E2E_ADMIN } from '../../fixtures/seedData'
import { walkByTitle, ticketTypeCount } from '../../support/adminDb'

// e2e-p3 SC1: creating a walk makes a DRAFT that the public site does not show. The cover upload
// is tested at the browser boundary: S3 is not configured in CI, so /api/admin/upload is stubbed.

const START = '2099-12-31T23:00'
const END_BEFORE_START = '2099-12-31T20:00'
const END = '2100-01-01T02:00'
const COVER = '/images/parks/gbs.jpg'
const UPLOAD = '**/api/admin/upload*'
/** A 1x1 PNG. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
)

test('a new walk needs only a title and a start (no guide), and is saved as a hidden draft', async ({ page, p3, db, guestView }) => {
  const title = p3.name('Walk')
  const form = new AdminWalkForm(page)
  await form.gotoNew()

  await expect(form.createDraftButton).toBeDisabled()
  await form.title.fill(title)
  await expect(form.createDraftButton).toBeDisabled()
  await form.field('Начало').fill(START)
  await expect(form.createDraftButton).toBeEnabled()
  await expect(form.guide).toHaveValue('')

  await form.field('Окончание').fill(END_BEFORE_START)
  await form.createDraftButton.click()
  await expect(form.message('Дата окончания не может быть раньше даты начала').first()).toBeVisible()
  expect(await walkByTitle(db, title)).toBeNull()

  await form.field('Окончание').fill(END)
  await form.ticketName(0).fill('Взрослый')
  await form.ticketPrice(0).fill('1500')
  await form.ticketQuantity(0).fill('10')
  await form.createDraftButton.click()

  await expect(page).toHaveURL((url) => /^\/admin\/walks\/[0-9a-f-]{36}$/.test(url.pathname))
  await expect(form.badge).toHaveText('Черновик')
  const createdBanner = page.getByRole('status', { name: 'Черновик создан' })
  await expect(createdBanner).toContainText('не виден на сайте')
  await expect(createdBanner).toContainText('Гид')

  const walk = await walkByTitle(db, title)
  expect(walk).toMatchObject({ status: 'DRAFT', capacity: 10, priceKopecks: 150_000, createdBy: E2E_ADMIN.email })
  expect(await ticketTypeCount(db, walk!.id)).toBe(1)

  const res = await guestView.goto(`/walks/${walk!.slug}`)
  expect(res?.status()).toBe(404)
  await guestView.goto('/walks')
  await expect(guestView.locator(`a[href="/walks/${walk!.slug}"]`)).toHaveCount(0)

  await page.goto('/admin/walks?tab=draft')
  await expect(page.getByText(title, { exact: true })).toBeVisible()
})

test('an uploaded cover is sent to the upload API and its URL is used', async ({ page }) => {
  let upload: { url: string; method: string; body: string } | null = null
  await page.route(UPLOAD, async (route) => {
    const request = route.request()
    upload = { url: request.url(), method: request.method(), body: request.postDataBuffer()?.toString('latin1') ?? '' }
    await route.fulfill({ json: { url: COVER } })
  })
  const form = new AdminWalkForm(page)
  await form.gotoNew()

  await page.locator('input[type="file"]').setInputFiles({ name: 'cover.png', mimeType: 'image/png', buffer: PNG })

  await expect(form.coverUrl).toHaveValue(COVER)
  expect(upload).not.toBeNull()
  expect(upload!.method).toBe('POST')
  expect(new URL(upload!.url).searchParams.get('folder')).toBe('walks')
  expect(upload!.body).toContain('name="file"')
  expect(upload!.body).toContain('Content-Type: image/jpeg')
})

test('a failed upload says so and leaves the cover empty', async ({ page }) => {
  await page.route(UPLOAD, (route) => route.fulfill({ status: 500, json: { error: 'upload failed' } }))
  const form = new AdminWalkForm(page)
  await form.gotoNew()

  await page.locator('input[type="file"]').setInputFiles({ name: 'cover.png', mimeType: 'image/png', buffer: PNG })

  await expect(page.getByText('upload failed')).toBeVisible()
  await expect(form.coverUrl).toHaveValue('')
})
