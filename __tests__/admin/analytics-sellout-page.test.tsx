import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { render, screen, within } from '@testing-library/react'
import type { AnalyticsData } from '@/types/analytics'

const { getAnalyticsMock } = vi.hoisted(() => ({ getAnalyticsMock: vi.fn() }))

vi.mock('@/lib/admin/analytics/queries', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/admin/analytics/queries')>()),
  getAnalytics: getAnalyticsMock,
}))
vi.mock('@/lib/prisma', () => ({ prisma: {} }))

import AnalyticsPage from '@/app/admin/analytics/page'
import { resolveServerTree } from './helpers/resolveServerTree'

type SellOut = AnalyticsData['sellOut']
type Row = SellOut['rows'][number]
const TITLE = 'Как быстро раскупают'
const HEADERS = ['Прогулка', 'Начало', 'Раскуплена', 'Продано за 7 дней до', 'Продано за 1 день до']
const NOT_REACHED_NOTE = '«—» в столбцах «Продано за…» — срок ещё не наступил'
const ALL_TYPES = ['EXPEDITION', 'CERTIFICATE', 'QUESTION', 'PRIVATE_WALK', 'PRIVATE_CONSULTATION', 'PRIVATE_LECTURE'] as const

const data = (sellOut: SellOut): AnalyticsData => ({
  revenue: { totalKopecks: 0, orderCount: 0, byBucket: [], needsReview: { count: 0, kopecks: 0 }, missingPaidAt: 0 },
  walkRevenue: { rows: [], total: 0 },
  fill: { rows: [], total: 0 },
  sellOut,
  abandonment: { paid: 0, notPaid: 0, inProgress: 0, rate: null },
  ticketMix: { types: [], totalUnits: 0, binocularShare: null, binocularUnits: 0 },
  repeat: { buyers: 0, repeat: 0, share: null, medianGapDays: null },
  leadTime: { medianDays: null, paidAfterStart: 0, buckets: ['0', '1-3', '4-7', '8-14', '15+'].map(key => ({ key: key as '0', count: 0 })) },
  requests: { total: 0, byType: ALL_TYPES.map(type => ({ type, count: 0 })) },
  signups: { total: 0, byBucket: [] },
  sources: { channels: [], campaigns: [], campaignsTotal: 0, totalKopecks: 0, unknownOrders: 0, orders: 0, countingStartedOn: null },
})

const row = (walkId: string, over: Partial<Row> = {}): Row => ({
  walkId, title: walkId, startsAt: '2026-12-10T06:00:00.000Z', capacity: 10,
  soldOut: false, daysBeforeStart: null, shareAt7: 0.5, shareAt1: 0.8, ...over,
})

const FULL: SellOut = {
  rows: [
    row('Утки', { soldOut: true, daysBeforeStart: 5, shareAt7: 1.2, shareAt1: 1.2 }),
    row('Совы', { soldOut: true, daysBeforeStart: 0, shareAt7: 0.6, shareAt1: 0.9 }),
    row('Дятлы', { shareAt7: 0.3, shareAt1: 0.4 }),
    row('Синицы', { soldOut: true, daysBeforeStart: null }),
  ],
  total: 8,
  soldOutCount: 3,
  medianDays: 5,
}

const renderPage = async () =>
  render(await resolveServerTree(AnalyticsPage({ searchParams: Promise.resolve({}) })))
const section = () => within(screen.getByRole('region', { name: TITLE }))
const cellsOf = (title: string) =>
  within(section().getByText(title).closest('tr')!).getAllByRole('cell').map(c => c.textContent)

beforeEach(() => {
  vi.clearAllMocks()
  getAnalyticsMock.mockResolvedValue(data(FULL))
})

describe('«Как быстро раскупают» table (SC-12)', () => {
  it('one header row with the five columns, in order', async () => {
    await renderPage()
    const headerRows = section().getAllByRole('row').filter(r => r.closest('thead'))
    expect(headerRows).toHaveLength(1)
    expect(within(headerRows[0]).getAllByRole('columnheader').map(h => h.textContent)).toEqual(HEADERS)
  })

  it('sold-out cell: «за N дн.», «В день прогулки», «Не раскуплена», «—» when the moment is unknown', async () => {
    await renderPage()
    expect(cellsOf('Утки')[2]).toBe('за 5 дн.')
    expect(cellsOf('Совы')[2]).toBe('В день прогулки')
    expect(cellsOf('Дятлы')[2]).toBe('Не раскуплена')
    expect(cellsOf('Синицы')[2]).toBe('—')
  })

  it('shares as whole percents, over 100% as is; null → «—»', async () => {
    getAnalyticsMock.mockResolvedValue(data({ ...FULL, rows: [...FULL.rows, row('Чайки', { shareAt7: null, shareAt1: null })] }))
    await renderPage()
    expect(cellsOf('Утки').slice(3)).toEqual(['120%', '120%'])
    expect(cellsOf('Совы').slice(3)).toEqual(['60%', '90%'])
    expect(cellsOf('Чайки').slice(3)).toEqual(['—', '—'])
  })

  it('the start cell is formatted like the fill block', async () => {
    await renderPage()
    expect(cellsOf('Утки')[1]).toMatch(/10 дек.*09:00/)
  })
})

describe('«Как быстро раскупают» summary and notes (SC-13)', () => {
  it('«Раскуплено полностью» «3 из 8» and «Медиана» «5 дн.»', async () => {
    await renderPage()
    expect(section().getByText('Раскуплено полностью').nextElementSibling).toHaveTextContent('3 из 8')
    expect(section().getByText('Медиана').nextElementSibling).toHaveTextContent('5 дн.')
  })

  it('no median → «—»', async () => {
    getAnalyticsMock.mockResolvedValue(data({ ...FULL, soldOutCount: 0, medianDays: null }))
    await renderPage()
    expect(section().getByText('Медиана').nextElementSibling).toHaveTextContent('—')
  })

  it('the not-reached note appears when a share is pending', async () => {
    getAnalyticsMock.mockResolvedValue(data({ ...FULL, rows: [row('Чайки', { shareAt1: null })] }))
    await renderPage()
    expect(section().getByText(NOT_REACHED_NOTE)).toBeInTheDocument()
  })

  it('no note when every share is known, or «—» comes only from capacity 0', async () => {
    await renderPage()
    expect(section().queryByText(NOT_REACHED_NOTE)).toBeNull()
    getAnalyticsMock.mockResolvedValue(data({ ...FULL, rows: [row('Пусто', { capacity: 0, shareAt7: null, shareAt1: null })] }))
    await renderPage()
    expect(screen.getAllByRole('region', { name: TITLE }).at(-1)!.textContent).not.toContain(NOT_REACHED_NOTE)
  })

  it('no walks → «Нет данных за выбранный период»', async () => {
    getAnalyticsMock.mockResolvedValue(data({ rows: [], total: 0, soldOutCount: 0, medianDays: null }))
    await renderPage()
    expect(section().getByText('Нет данных за выбранный период')).toBeInTheDocument()
  })

  it('more walks than rows → the row-limit note', async () => {
    await renderPage()
    expect(section().getByText('показаны 4 из 8')).toBeInTheDocument()
  })

  it('the section file has no client JS and no inline style', () => {
    const source = readFileSync(join(process.cwd(), 'app', 'admin', 'analytics', 'SellOutSection.tsx'), 'utf8')
    expect(source).not.toMatch(/'use client'|style=\{/)
  })
})

describe('placement and «Как считается» (SC-14)', () => {
  it('comes right after «Заполняемость прогулок»', async () => {
    await renderPage()
    const names = screen.getAllByRole('region').map(r => r.getAttribute('aria-labelledby'))
      .map(id => document.getElementById(id ?? '')?.textContent)
    expect(names[names.indexOf('Заполняемость прогулок') + 1]).toBe(TITLE)
  })

  it('explains capacity, calendar days, over 100%, «—», undated payments, median and refunds', async () => {
    await renderPage()
    const text = section().getByText('Как считается').closest('details')?.textContent ?? ''
    for (const fact of [
      /текущей вместимости/i,
      /календарных дней/i,
      /московское время/i,
      /«В день прогулки»/,
      /больше 100%/,
      /«—»/,
      /нет даты.{0,40}занижена/i,
      /медиана/i,
      /возвратов/i,
    ]) {
      expect(text).toMatch(fact)
    }
  })
})
