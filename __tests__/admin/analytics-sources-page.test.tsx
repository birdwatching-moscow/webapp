import { describe, it, expect, vi, beforeEach } from 'vitest'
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

const TITLE = 'Откуда покупатели'
const ALL_TYPES = ['EXPEDITION', 'CERTIFICATE', 'QUESTION', 'PRIVATE_WALK', 'PRIVATE_CONSULTATION', 'PRIVATE_LECTURE'] as const
const EMPTY_SOURCES: AnalyticsData['sources'] = {
  channels: [], campaigns: [], campaignsTotal: 0, totalKopecks: 0, unknownOrders: 0, orders: 0, countingStartedOn: null,
}

const data = (sources: AnalyticsData['sources']): AnalyticsData => ({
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

const FULL: AnalyticsData['sources'] = {
  orders: 6,
  totalKopecks: 1_100_000,
  unknownOrders: 2,
  channels: [
    // visitor-conversion: fixture-only additions (visitors, conversion, countingStartedOn)
    { label: 'Telegram', orders: 3, kopecks: 600_000, share: 6 / 11, visitors: 0, conversion: null },
    { label: 'ВКонтакте', orders: 1, kopecks: 400_000, share: 4 / 11, visitors: 0, conversion: null },
    { label: 'Прямой заход / неизвестно', orders: 2, kopecks: 100_000, share: 1 / 11, visitors: null, conversion: null },
  ],
  campaigns: Array.from({ length: 20 }, (_, i) => ({ campaign: `camp-${i}`, channel: 'Telegram', orders: 1, kopecks: 1000, visitors: 0, conversion: null })),
  campaignsTotal: 23,
  countingStartedOn: null,
}

const renderPage = async () =>
  render(await resolveServerTree(AnalyticsPage({ searchParams: Promise.resolve({}) })))

const section = () => screen.getByRole('region', { name: TITLE })

beforeEach(() => {
  vi.clearAllMocks()
  getAnalyticsMock.mockResolvedValue(data(FULL))
})

describe('«Откуда покупатели» (SC-20)', () => {
  it('shows channels with orders, revenue and share; no separate unknown-count line', async () => {
    await renderPage()
    const s = within(section())
    expect(s.getByRole('heading', { level: 2, name: TITLE })).toBeInTheDocument()
    expect(s.getByRole('cell', { name: 'Telegram' })).toBeInTheDocument()
    expect(s.getByText('55%')).toBeInTheDocument()
    expect(s.getAllByText(/6\s000 ₽/).length).toBeGreaterThan(0)
    // Changed at the human's request: the «Заказов без источника» line was removed (the unknown row already shows it).
    expect(s.queryByText(/без источника/i)).toBeNull()
    expect(s.getByRole('cell', { name: 'Прямой заход / неизвестно' })).toBeInTheDocument()
  })

  it('campaign sub-table shows 20 rows and «ещё 3»', async () => {
    await renderPage()
    const s = within(section())
    expect(s.getAllByText(/^camp-\d+$/)).toHaveLength(20)
    expect(s.getByText('ещё 3')).toBeInTheDocument()
  })

  it('campaign rows show their share of all revenue for the period', async () => {
    getAnalyticsMock.mockResolvedValue(data({
      ...FULL,
      campaigns: [{ campaign: 'dekabr', channel: 'Telegram', orders: 2, kopecks: 330_000, visitors: 0, conversion: null }],
      campaignsTotal: 1,
    }))
    await renderPage()
    const row = within(section()).getByText('dekabr').closest('tr')!
    expect(row).toHaveTextContent('30%')
  })

  it('one table with one header row: column headings are not repeated for campaigns', async () => {
    await renderPage()
    const s = within(section())
    expect(s.getAllByRole('table')).toHaveLength(1)
    for (const name of ['Заказов', 'Выручка', 'Доля']) {
      expect(s.getAllByRole('columnheader', { name })).toHaveLength(1)
    }
    expect(s.getByRole('columnheader', { name: 'По кампаниям' })).toBeInTheDocument()
  })

  it('«Как считается» states the rules', async () => {
    await renderPage()
    const summary = within(section()).getByText('Как считается')
    expect(summary.tagName).toBe('SUMMARY')
    const text = summary.closest('details')?.textContent ?? ''
    for (const fact of [/оплаченные заказы/i, /по дате оплаты/i, /первый переход/i, /UTM-метк/i, /90 дней/, /другом устройстве/i, /прямой заход \/ неизвестно/i]) {
      expect(text).toMatch(fact)
    }
  })

  it('empty: heading and «Нет данных за выбранный период», no NaN', async () => {
    getAnalyticsMock.mockResolvedValue(data(EMPTY_SOURCES))
    await renderPage()
    expect(within(section()).getByText('Нет данных за выбранный период')).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/NaN|Infinity|undefined/)
  })
})

describe('«Откуда покупатели» is the last block (SC-21)', () => {
  it('comes right after «Новые пользователи»', async () => {
    await renderPage()
    const names = screen.getAllByRole('region').map(r => r.getAttribute('aria-labelledby'))
      .map(id => document.getElementById(id ?? '')?.textContent)
    expect(names).toHaveLength(10) // walk-sell-out-speed adds a block (approved by the owner)
    expect(names.slice(-2)).toEqual(['Новые пользователи', TITLE])
  })
})
