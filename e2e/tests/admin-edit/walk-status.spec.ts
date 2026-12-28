import { test, expect } from '../../fixtures'
import type { Page } from '@playwright/test'
import { AdminWalkForm } from '../../pages/AdminWalkForm'
import { ConfirmDialog } from '../../pages/ConfirmDialog'
import { insertWalk, walkById } from '../../support/adminDb'

// e2e-p3 SC4: cancelling, reactivating and deleting a walk, and what the public site shows for
// each status. Only ACTIVE walks have a public page; a cancelled or finished walk's URL redirects
// to /walks, other statuses answer 404. Only future ACTIVE walks are listed.

const PAST_START = '2020-06-01T07:00:00.000Z'

const publicStatus = async (guest: Page, slug: string) => (await guest.goto(`/walks/${slug}`))?.status()

/** A finished or cancelled event's page: a real HTTP 308 to the list (seo-part-10), not a 200 or a client-side redirect. */
const redirectsToList = async (guest: Page, slug: string, list: '/walks' | '/expeditions') => {
  const res = await guest.goto(`${list}/${slug}`)
  const hop = await res?.request().redirectedFrom()?.response()
  return { status: hop?.status(), landedOn: res ? new URL(res.url()).pathname : undefined }
}

const isListed = async (guest: Page, slug: string) => {
  await guest.goto('/walks')
  return (await guest.locator(`a[href="/walks/${slug}"]`).count()) > 0
}

test('cancelling hides a walk from the site (its URL redirects to /walks), and reactivating brings it back', async ({ page, p3, db, guestView }) => {
  const title = p3.name('Cancel')
  const { id, slug } = await insertWalk(db, { title, status: 'ACTIVE', complete: true })
  const form = new AdminWalkForm(page)
  await form.goto(id)

  await form.cancelWalkButton.click()
  await new ConfirmDialog(page, 'Отменить прогулку?').button('Отменить прогулку').click()

  await expect.poll(async () => (await walkById(db, id))!.status).toBe('CANCELLED')
  expect(await redirectsToList(guestView, slug, '/walks')).toEqual({ status: 308, landedOn: '/walks' })
  expect(await isListed(guestView, slug)).toBe(false)
  await page.goto(`/admin/walks?tab=all&q=${encodeURIComponent(p3.tag)}&status=CANCELLED`)
  await expect(page.getByText(title, { exact: true })).toBeVisible()

  await form.goto(id)
  await form.reactivateButton.click()

  await expect.poll(async () => (await walkById(db, id))!.status).toBe('ACTIVE')
  expect(await publicStatus(guestView, slug)).toBe(200)
  expect(await isListed(guestView, slug)).toBe(true)
})

test('a cancelled walk that has already started cannot be reactivated', async ({ page, p3, db }) => {
  const { id } = await insertWalk(db, { title: p3.name('Past cancel'), status: 'CANCELLED', complete: true, startsAt: PAST_START })
  const form = new AdminWalkForm(page)
  await form.goto(id)

  await expect(form.badge).toHaveText('Отменена')
  await expect(form.reactivateButton).toHaveCount(0)
})

test('deleting a draft keeps the row as DELETED and hides it everywhere', async ({ page, p3, db, guestView }) => {
  const title = p3.name('Delete')
  const { id, slug } = await insertWalk(db, { title, status: 'DRAFT', complete: false })
  const form = new AdminWalkForm(page)
  await form.goto(id)

  await form.deleteDraftButton.click()
  await new ConfirmDialog(page, 'Удалить черновик?').button('Удалить').click()

  await expect.poll(async () => (await walkById(db, id))?.status).toBe('DELETED')
  for (const tab of ['active', 'draft', 'all']) {
    await page.goto(`/admin/walks?tab=${tab}&q=${encodeURIComponent(p3.tag)}`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Прогулки')
    await expect(page.getByText(title, { exact: true }), tab).toHaveCount(0)
  }
  expect(await publicStatus(guestView, slug)).toBe(404)
})

test('only ACTIVE walks have a public page (cancelled and finished ones redirect), and only future ones are listed', async ({ p3, db, guestView }) => {
  for (const status of ['DRAFT', 'DELETED'] as const) {
    const { slug } = await insertWalk(db, { title: p3.name(status), status, complete: true })
    expect(await publicStatus(guestView, slug), status).toBe(404)
    expect(await isListed(guestView, slug), status).toBe(false)
  }
  for (const status of ['CANCELLED', 'PAST'] as const) {
    const { slug } = await insertWalk(db, { title: p3.name(status), status, complete: true })
    expect(await redirectsToList(guestView, slug, '/walks'), status).toEqual({ status: 308, landedOn: '/walks' })
    expect(await isListed(guestView, slug), status).toBe(false)
  }

  // An ACTIVE walk that has started is no longer listed (its page is a tracked, separate question)
  const started = await insertWalk(db, { title: p3.name('Started'), status: 'ACTIVE', complete: true, startsAt: PAST_START })
  expect(await isListed(guestView, started.slug)).toBe(false)

  const upcoming = await insertWalk(db, { title: p3.name('Upcoming'), status: 'ACTIVE', complete: true })
  expect(await publicStatus(guestView, upcoming.slug)).toBe(200)
  expect(await isListed(guestView, upcoming.slug)).toBe(true)
})
