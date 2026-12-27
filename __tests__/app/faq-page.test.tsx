import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// admin-faq SC25–SC27: /faq reads published items from the database.

const { findManyMock } = vi.hoisted(() => ({ findManyMock: vi.fn() }))

vi.mock('@/lib/prisma', () => ({ prisma: { faq: { findMany: findManyMock } } }))

import FAQPage from '@/app/(site)/faq/page'

const PUBLISHED = [
  { id: 5, question: 'Сколько человек в группе?', answer: 'Не более **15**.' },
  { id: 2, question: 'Как записаться?', answer: 'Через форму.' },
]

const renderPage = async () => render(await FAQPage())

beforeEach(() => {
  vi.clearAllMocks()
  findManyMock.mockResolvedValue(PUBLISHED)
})

describe('/faq — data (SC25)', () => {
  it('queries only published items, ordered by order then id, selecting id/question/answer', async () => {
    await renderPage()
    expect(findManyMock).toHaveBeenCalledWith({
      where: { published: true },
      orderBy: [{ order: 'asc' }, { id: 'asc' }],
      select: { id: true, question: true, answer: true },
    })
  })

  it('renders items in the returned order as dt/dd pairs, answers as markdown', async () => {
    const { container } = await renderPage()
    expect([...container.querySelectorAll('dt')].map(dt => dt.textContent)).toEqual([
      'Сколько человек в группе?',
      'Как записаться?',
    ])
    const dds = container.querySelectorAll('dd')
    expect(dds).toHaveLength(2)
    expect(dds[0].querySelector('strong')?.textContent).toBe('15')
  })
})

describe('/faq — empty state (SC26)', () => {
  it('shows the empty-state text and no list when nothing is published', async () => {
    findManyMock.mockResolvedValue([])
    const { container } = await renderPage()
    expect(screen.getByText('Скоро здесь появятся ответы на частые вопросы.')).toBeInTheDocument()
    expect(container.querySelector('dl')).toBeNull()
  })
})

describe('/faq — header and server rendering (SC27)', () => {
  it('still renders the «Вопросы и ответы о бёрдвотчинге» title and the subtitle', async () => {
    await renderPage()
    expect(screen.getByRole('heading', { level: 1, name: 'Вопросы и ответы о бёрдвотчинге' })).toBeInTheDocument()
    expect(screen.getByText(/Ответы на вопросы о прогулках, экспедициях/)).toBeInTheDocument()
  })

  it.each([
    ['app/(site)/faq/page.tsx'],
    ['components/faq/FAQ.tsx'],
    ['components/faq/FaqAnswer.tsx'],
  ])('%s has no "use client"', (file) => {
    expect(readFileSync(join(process.cwd(), file), 'utf8')).not.toMatch(/['"]use client['"]/)
  })

  it('FAQ.tsx no longer holds a hardcoded question list', () => {
    const source = readFileSync(join(process.cwd(), 'components/faq/FAQ.tsx'), 'utf8')
    expect(source).not.toContain('Как проходят городские прогулки?')
  })
})
