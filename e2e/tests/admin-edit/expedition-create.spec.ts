import { test, expect } from '../../fixtures'
import { AdminExpeditionForm } from '../../pages/AdminExpeditionForm'
import { PublicExpedition } from '../../pages/PublicExpedition'
import { E2E_ADMIN, E2E_GUIDE_NAME } from '../../fixtures/seedData'
import { expeditionByTitle, expeditionChildren } from '../../support/adminDb'

// e2e-p3c SC1: creating an expedition makes a hidden DRAFT with spots from its ticket quantities.

const START = '2099-12-20'
const END = '2099-12-22'
const COVER = '/images/parks/gbs.jpg'
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
)

test('a new expedition needs a title and a start, and is saved as a hidden draft', async ({ page, p3, db, guestView }) => {
  const title = p3.name('Expedition')
  const form = new AdminExpeditionForm(page)
  await form.gotoNew()

  await expect(form.createDraftButton).toBeDisabled()
  await form.title.fill(title)
  await expect(form.createDraftButton).toBeDisabled()
  await form.field('Начало').fill(START)
  await expect(form.createDraftButton).toBeEnabled()

  await form.field('Окончание').fill(START)
  await form.createDraftButton.click()
  await expect(form.message('Дата окончания не может быть раньше даты начала').first()).toBeVisible()
  expect(await expeditionByTitle(db, title)).toBeNull()

  await form.field('Окончание').fill(END)
  await form.coverUrl.fill(COVER)
  await form.guide(E2E_GUIDE_NAME).check()
  await form.ticketName(0).fill('Стандартный')
  await form.ticketPrice(0).fill('90000')
  await form.ticketQuantity(0).fill('8')
  await form.createDraftButton.click()

  await expect(page).toHaveURL((url) => url.pathname === '/admin/expeditions' && url.searchParams.get('tab') === 'draft')
  await expect(page.getByText(title, { exact: true })).toBeVisible()

  const expedition = await expeditionByTitle(db, title)
  expect(expedition).toMatchObject({ status: 'DRAFT', totalSpots: 8, spotsLeft: 8, durationDays: 3, createdBy: E2E_ADMIN.email })
  const children = await expeditionChildren(db, expedition!.id)
  expect(children.ticketTypes).toEqual([expect.objectContaining({ priceKopecks: 9_000_000 })])
  expect(children.guides).toEqual([E2E_GUIDE_NAME])
  expect(children.days).toEqual([])

  const visitor = new PublicExpedition(guestView)
  expect((await visitor.goto(expedition!.slug))?.status()).toBe(404)
  expect(await visitor.isListed(expedition!.slug)).toBe(false)
})

test('an uploaded cover goes to the expeditions folder', async ({ page }) => {
  let folder: string | null = null
  await page.route('**/api/admin/upload*', async (route) => {
    folder = new URL(route.request().url()).searchParams.get('folder')
    await route.fulfill({ json: { url: COVER } })
  })
  const form = new AdminExpeditionForm(page)
  await form.gotoNew()

  await page.locator('input[type="file"]').first().setInputFiles({ name: 'cover.png', mimeType: 'image/png', buffer: PNG })

  await expect(form.coverUrl).toHaveValue(COVER)
  expect(folder).toBe('expeditions')
})
