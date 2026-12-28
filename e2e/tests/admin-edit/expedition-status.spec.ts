import { test, expect } from '../../fixtures'
import type { Page } from '@playwright/test'
import { AdminExpeditionForm } from '../../pages/AdminExpeditionForm'
import { ConfirmDialog } from '../../pages/ConfirmDialog'
import { PublicExpedition } from '../../pages/PublicExpedition'
import { expeditionById, insertExpedition, insertRequest } from '../../support/adminDb'
import { uniqueEmail } from '../../support/isolation'

// e2e-p3c SC10: cancel, reactivate and delete, and what the public site shows for each status.
// A cancelled or finished expedition's URL redirects to /expeditions; DRAFT and DELETED answer 404.

const PAST_START = '2020-06-01'
const PAST_END = '2020-06-03'

/** A finished or cancelled event's page: a real HTTP 308 to the list (seo-part-10), not a 200 or a client-side redirect. */
const redirectsToList = async (guest: Page, slug: string, list: '/walks' | '/expeditions') => {
  const res = await guest.goto(`${list}/${slug}`)
  const hop = await res?.request().redirectedFrom()?.response()
  return { status: hop?.status(), landedOn: res ? new URL(res.url()).pathname : undefined }
}

test('cancelling hides an expedition (its URL redirects to /expeditions), and reactivating brings it back', async ({ page, p3, db, guestView }) => {
  const title = p3.name('Cancel exp')
  const { id, slug } = await insertExpedition(db, { title, status: 'ACTIVE', complete: true })
  const form = new AdminExpeditionForm(page)
  const visitor = new PublicExpedition(guestView)
  await form.goto(id)

  await form.cancelButton.click()
  await new ConfirmDialog(page, 'Отменить экспедицию?').button('Отменить экспедицию').click()

  await expect.poll(async () => (await expeditionById(db, id))!.status).toBe('CANCELLED')
  expect(await redirectsToList(guestView, slug, '/expeditions')).toEqual({ status: 308, landedOn: '/expeditions' })
  expect(await visitor.isListed(slug)).toBe(false)
  await page.goto(`/admin/expeditions?tab=all&q=${encodeURIComponent(p3.tag)}&status=CANCELLED`)
  await expect(page.getByText(title, { exact: true })).toBeVisible()

  await form.goto(id)
  await expect(form.badge).toHaveText('Отменена')
  await expect(form.saveButton).toHaveCount(0)
  await form.reactivateButton.click()

  await expect.poll(async () => (await expeditionById(db, id))!.status).toBe('ACTIVE')
  expect((await visitor.goto(slug))?.status()).toBe(200)
  expect(await visitor.isListed(slug)).toBe(true)
})

test('a cancelled expedition that has started cannot be reactivated', async ({ page, p3, db }) => {
  const { id } = await insertExpedition(db, {
    title: p3.name('Past cancel exp'), status: 'CANCELLED', complete: true, startsAt: PAST_START, endsAt: PAST_END,
  })
  const form = new AdminExpeditionForm(page)
  await form.goto(id)

  await expect(form.badge).toHaveText('Отменена')
  await expect(form.reactivateButton).toHaveCount(0)
})

test('deleting a draft keeps the row as DELETED and hides it everywhere', async ({ page, p3, db, guestView }) => {
  const title = p3.name('Delete exp')
  const { id, slug } = await insertExpedition(db, { title, status: 'DRAFT', complete: false })
  const form = new AdminExpeditionForm(page)
  await form.goto(id)

  await form.deleteDraftButton.click()
  await new ConfirmDialog(page, 'Удалить черновик?').button('Удалить').click()

  await expect.poll(async () => (await expeditionById(db, id))?.status).toBe('DELETED')
  for (const tab of ['active', 'draft', 'all']) {
    await page.goto(`/admin/expeditions?tab=${tab}&q=${encodeURIComponent(p3.tag)}`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Экспедиции')
    await expect(page.getByText(title, { exact: true }), tab).toHaveCount(0)
  }
  expect((await new PublicExpedition(guestView).goto(slug))?.status()).toBe(404)
})

test('a draft with a request cannot be deleted', async ({ page, p3, db }) => {
  const { id } = await insertExpedition(db, { title: p3.name('Requested exp'), status: 'DRAFT', complete: false })
  await insertRequest(db, { type: 'EXPEDITION', name: p3.name('Blocking request'), email: uniqueEmail('p3-block-delete'), expeditionId: id })
  const form = new AdminExpeditionForm(page)
  await form.goto(id)

  await form.deleteDraftButton.click()
  await new ConfirmDialog(page, 'Удалить черновик?').button('Удалить').click()

  await expect(form.message('Нельзя удалить экспедицию с заявками.')).toBeVisible()
  expect((await expeditionById(db, id))!.status).toBe('DRAFT')
})

test('only ACTIVE expeditions have a public page (cancelled and finished ones redirect), and only future ones are listed', async ({ p3, db, guestView }) => {
  const visitor = new PublicExpedition(guestView)
  for (const status of ['DRAFT', 'DELETED'] as const) {
    const { slug } = await insertExpedition(db, { title: p3.name(`Exp ${status}`), status, complete: true })
    expect((await visitor.goto(slug))?.status(), status).toBe(404)
    expect(await visitor.isListed(slug), status).toBe(false)
  }
  for (const status of ['CANCELLED', 'PAST'] as const) {
    const { slug } = await insertExpedition(db, { title: p3.name(`Exp ${status}`), status, complete: true })
    expect(await redirectsToList(guestView, slug, '/expeditions'), status).toEqual({ status: 308, landedOn: '/expeditions' })
    expect(await visitor.isListed(slug), status).toBe(false)
  }

  const started = await insertExpedition(db, { title: p3.name('Exp started'), status: 'ACTIVE', complete: true, startsAt: PAST_START, endsAt: PAST_END })
  expect(await visitor.isListed(started.slug)).toBe(false)

  const upcoming = await insertExpedition(db, { title: p3.name('Exp upcoming'), status: 'ACTIVE', complete: true })
  expect((await visitor.goto(upcoming.slug))?.status()).toBe(200)
  expect(await visitor.isListed(upcoming.slug)).toBe(true)
})
