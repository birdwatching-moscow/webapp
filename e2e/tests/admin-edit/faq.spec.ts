import { test, expect } from '../../fixtures'
import type { Page } from '@playwright/test'
import { ConfirmDialog } from '../../pages/ConfirmDialog'
import { faqRows } from '../../support/adminDb'

// e2e-p3 SC5, SC6: FAQ entries made in the admin show on /faq; the order set by dragging sticks.

const FAQ_API = '/api/admin/faq'

/** This test's questions, in the order the admin list shows them. */
const adminQuestions = (page: Page, tag: string) =>
  page.getByTestId('faq-question').filter({ hasText: tag }).allTextContents()

const row = (page: Page, question: string) => page.getByRole('listitem').filter({ hasText: question })

const saveForm = async (page: Page) => {
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click()
  await expect(page).toHaveURL((url) => url.pathname === '/admin/faq')
}

test('an entry is validated, published, edited, hidden and deleted, and /faq follows', async ({ page, p3, db, guestView }) => {
  let apiCalls = 0
  page.on('request', (req) => {
    if (new URL(req.url()).pathname.startsWith(FAQ_API) && req.method() !== 'GET') apiCalls++
  })

  await page.goto('/admin/faq/new')
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click()
  await expect(page.locator('#faq-question-error')).toBeVisible()
  await expect(page.locator('#faq-answer-error')).toBeVisible()
  await expect(page.locator('#faq-question')).toHaveAttribute('aria-invalid', 'true')
  await expect(page.locator('#faq-answer')).toHaveAttribute('aria-invalid', 'true')
  expect(apiCalls).toBe(0)

  const question = p3.name('Question')
  const answer = `Ответ ${p3.tag}`
  await page.locator('#faq-question').fill(question)
  await page.locator('#faq-answer').fill(answer)
  await expect(page.getByRole('checkbox', { name: 'Опубликован' })).toBeChecked()
  await saveForm(page)

  await expect(row(page, question)).toContainText('Опубликовано')
  await guestView.goto('/faq')
  await expect(guestView.getByText(question, { exact: true })).toBeVisible()
  await expect(guestView.getByText(answer)).toBeVisible()

  const edited = p3.name('Edited question')
  await row(page, question).getByRole('link', { name: 'Изменить' }).click()
  await page.locator('#faq-question').fill(edited)
  await saveForm(page)
  await guestView.goto('/faq')
  await expect(guestView.getByText(edited, { exact: true })).toBeVisible()
  await expect(guestView.getByText(question, { exact: true })).toHaveCount(0)

  await row(page, edited).getByRole('link', { name: 'Изменить' }).click()
  await page.getByRole('checkbox', { name: 'Опубликован' }).uncheck()
  await saveForm(page)
  await expect(row(page, edited)).toContainText('Скрыт')
  await guestView.goto('/faq')
  await expect(guestView.getByText(edited, { exact: true })).toHaveCount(0)

  await row(page, edited).getByRole('button', { name: 'Удалить', exact: true }).click()
  await new ConfirmDialog(page, 'Удалить вопрос?').button('Удалить').click()
  await expect(row(page, edited)).toHaveCount(0)
  await expect.poll(async () => (await faqRows(db, p3.tag)).length).toBe(0)
})

test.describe('order', () => {
  const create = async (page: Page, question: string) => {
    const res = await page.request.post(FAQ_API, { data: { question, answer: `Ответ: ${question}`, published: true } })
    expect(res.status(), question).toBeLessThan(300)
  }

  test('dragging reorders the entries, on /faq too', async ({ page, p3, db, guestView }) => {
    const [first, second, third] = ['One', 'Two', 'Three'].map((label) => p3.name(label))
    for (const question of [first, second, third]) await create(page, question)
    await page.goto('/admin/faq')
    expect(await adminQuestions(page, p3.tag)).toEqual([first, second, third])

    await row(page, third).dragTo(row(page, first))

    await expect.poll(() => adminQuestions(page, p3.tag)).toEqual([third, first, second])
    await expect(page.getByText('Сохранение порядка…')).toHaveCount(0)
    await page.reload()
    expect(await adminQuestions(page, p3.tag)).toEqual([third, first, second])

    await guestView.goto('/faq')
    const shown = await guestView.locator('dt').filter({ hasText: p3.tag }).allTextContents()
    expect(shown).toEqual([third, first, second])

    const orders = (await faqRows(db, p3.tag)).map((r) => r.order)
    expect(orders).toEqual([...orders].sort((a, b) => a - b))
    expect(new Set(orders).size).toBe(orders.length)
  })

  test('a failed save puts the old order back and says so', async ({ page, p3 }) => {
    const [first, second, third] = ['One', 'Two', 'Three'].map((label) => p3.name(label))
    for (const question of [first, second, third]) await create(page, question)
    await page.route(`**${FAQ_API}/reorder`, (route) => route.abort())
    await page.goto('/admin/faq')

    await row(page, third).dragTo(row(page, first))

    await expect(page.getByRole('alert').filter({ hasText: 'Не удалось сохранить порядок' })).toBeVisible()
    await expect.poll(() => adminQuestions(page, p3.tag)).toEqual([first, second, third])
  })
})
