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
import { ATTRIBUTION_COOKIE_DAYS } from '@/lib/attribution/constants'
import { resolveServerTree } from './helpers/resolveServerTree'

type Sources = AnalyticsData['sources']
const TITLE = 'Откуда покупатели'
const HEADERS = ['Канал', 'Посетителей', 'Заказов', 'Конверсия', 'Выручка', 'Доля']
const ALL_TYPES = ['EXPEDITION', 'CERTIFICATE', 'QUESTION', 'PRIVATE_WALK', 'PRIVATE_CONSULTATION', 'PRIVATE_LECTURE'] as const

const data = (sources: Sources): AnalyticsData => ({
  revenue: { totalKopecks: 0, orderCount: 0, byBucket: [], needsReview: { count: 0, kopecks: 0 }, missingPaidAt: 0 },
  walkRevenue: { rows: [], total: 0 },
  fill: { rows: [], total: 0 },
  sellOut: { rows: [], total: 0, soldOutCount: 0, medianDays: null }, // walk-sell-out-speed: fixture only
  abandonment: { paid: 0, notPaid: 0, inProgress: 0, rate: null },
  ticketMix: { types: [], totalUnits: 0, binocularShare: null, binocularUnits: 0 },
  repeat: { buyers: 0, repeat: 0, share: null, medianGapDays: null },
  leadTime: { medianDays: null, paidAfterStart: 0, buckets: ['0', '1-3', '4-7', '8-14', '15+'].map(key => ({ key: key as '0', count: 0 })) },
  requests: { total: 0, byType: ALL_TYPES.map(type => ({ type, count: 0 })) },
  signups: { total: 0, byBucket: [] },
  sources,
})

const SOURCES: Sources = {
  orders: 4,
  totalKopecks: 400_000,
  unknownOrders: 1,
  channels: [
    { label: 'Telegram', orders: 3, kopecks: 300_000, share: 0.75, visitors: 300, conversion: 0.01 },
    { label: 'Прямой заход / неизвестно', orders: 1, kopecks: 100_000, share: 0.25, visitors: null, conversion: null },
    { label: 'podcast', orders: 0, kopecks: 0, share: 0, visitors: 40, conversion: 0 },
  ],
  campaigns: [{ campaign: 'spring', channel: 'Telegram', orders: 5, kopecks: 300_000, visitors: 2, conversion: 2.5 }],
  campaignsTotal: 1,
  countingStartedOn: '2026-12-21',
}

const renderPage = async () =>
  render(await resolveServerTree(AnalyticsPage({ searchParams: Promise.resolve({}) })))
const section = () => within(screen.getByRole('region', { name: TITLE }))
const rowOf = (text: string) => section().getByText(text).closest('tr')!

beforeEach(() => {
  vi.clearAllMocks()
  getAnalyticsMock.mockResolvedValue(data(SOURCES))
})

describe('visitors and conversion in the sources table (SC-15)', () => {
  it('one header row with six columns, in order', async () => {
    await renderPage()
    const headerRows = section().getAllByRole('row').filter(r => r.closest('thead'))
    expect(headerRows).toHaveLength(1)
    expect(within(headerRows[0]).getAllByRole('columnheader').map(h => h.textContent)).toEqual(HEADERS)
  })

  it('«По кампаниям» spans all six columns', async () => {
    await renderPage()
    expect(section().getByRole('columnheader', { name: 'По кампаниям' })).toHaveAttribute('colspan', '6')
  })

  it('channel and campaign rows show visitors and conversion (one decimal; over 100% as is)', async () => {
    await renderPage()
    expect(rowOf('Telegram')).toHaveTextContent(/300.*3.*1,0%/)
    expect(rowOf('spring')).toHaveTextContent('250,0%')
    expect(rowOf('podcast')).toHaveTextContent('0,0%')
  })

  it('the unknown row shows «—» for visitors and conversion', async () => {
    await renderPage()
    const cells = within(rowOf('Прямой заход / неизвестно')).getAllByRole('cell').map(c => c.textContent)
    expect(cells[1]).toBe('—')
    expect(cells[3]).toBe('—')
  })

  it('visitors but no orders → the table, not the empty text', async () => {
    getAnalyticsMock.mockResolvedValue(data({
      ...SOURCES, orders: 0, totalKopecks: 0, unknownOrders: 0, campaigns: [], campaignsTotal: 0,
      channels: [{ label: 'podcast', orders: 0, kopecks: 0, share: null, visitors: 40, conversion: 0 }],
    }))
    await renderPage()
    expect(section().queryByText('Нет данных за выбранный период')).toBeNull()
    expect(rowOf('podcast')).toHaveTextContent('40')
  })

  it('no orders and no visitors → «Нет данных за выбранный период»', async () => {
    getAnalyticsMock.mockResolvedValue(data({
      ...SOURCES, orders: 0, totalKopecks: 0, unknownOrders: 0, channels: [], campaigns: [], campaignsTotal: 0,
    }))
    await renderPage()
    expect(section().getByText('Нет данных за выбранный период')).toBeInTheDocument()
  })

  it('the section file has no client JS and no inline style', () => {
    const source = readFileSync(join(process.cwd(), 'app', 'admin', 'analytics', 'SourcesSection.tsx'), 'utf8')
    expect(source).not.toMatch(/'use client'|style=\{/)
  })
})

describe('counting start and «Как считается» (SC-16)', () => {
  it('shows the first day with data', async () => {
    await renderPage()
    expect(section().getByText('Посетителей считаем с 21 дек 2026')).toBeInTheDocument()
  })

  it('no visits ever → «Посетителей пока не считали»', async () => {
    getAnalyticsMock.mockResolvedValue(data({ ...SOURCES, countingStartedOn: null }))
    await renderPage()
    expect(section().getByText('Посетителей пока не считали')).toBeInTheDocument()
  })

  it('explains what a visitor is and the limits', async () => {
    await renderPage()
    const text = section().getByText('Как считается').closest('details')?.textContent ?? ''
    for (const fact of [
      /посетитель — человек/i,
      /под таблицей/i,
      new RegExp(`${ATTRIBUTION_COOKIE_DAYS} дней`),
      /«—»/,
      /больше 100%/,
      /другом устройстве/i,
      /cookie/i,
    ]) {
      expect(text).toMatch(fact)
    }
  })
})
