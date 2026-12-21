import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import type { AnalyticsData } from '@/types/analytics'

const { getAnalyticsMock, authMock, notFoundMock } = vi.hoisted(() => ({
  getAnalyticsMock: vi.fn(),
  authMock: vi.fn(),
  notFoundMock: vi.fn(() => { throw new Error('NEXT_NOT_FOUND') }),
}))

vi.mock('@/lib/admin/analytics/queries', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/admin/analytics/queries')>()),
  getAnalytics: getAnalyticsMock,
}))
vi.mock('@/lib/prisma', () => ({ prisma: {} }))
vi.mock('@/lib/auth', () => ({ auth: authMock }))
vi.mock('next/navigation', () => ({ usePathname: () => '/admin/analytics', notFound: notFoundMock }))

import AnalyticsPage from '@/app/admin/analytics/page'
import AdminLayout from '@/app/admin/layout'
import { resolveServerTree } from './helpers/resolveServerTree'

const SECTIONS = [
  'Выручка',
  'Заполняемость прогулок',
  'Незавершённые заказы',
  'Типы билетов и бинокли',
  'Повторные покупатели',
  'За сколько дней покупают',
  'Заявки по типам',
  'Новые пользователи',
] as const

const EMPTY_TEXT = 'Нет данных за выбранный период'

const ALL_TYPES = ['EXPEDITION', 'CERTIFICATE', 'QUESTION', 'PRIVATE_WALK', 'PRIVATE_CONSULTATION', 'PRIVATE_LECTURE'] as const

const emptyData = (): AnalyticsData => ({
  revenue: { totalKopecks: 0, orderCount: 0, byBucket: [], needsReview: { count: 0, kopecks: 0 }, missingPaidAt: 0 },
  walkRevenue: { rows: [], total: 0 },
  fill: { rows: [], total: 0 },
  abandonment: { paid: 0, notPaid: 0, inProgress: 0, rate: null },
  ticketMix: { types: [], totalUnits: 0, binocularShare: null, binocularUnits: 0 },
  repeat: { buyers: 0, repeat: 0, share: null, medianGapDays: null },
  leadTime: {
    medianDays: null, paidAfterStart: 0,
    buckets: ['0', '1-3', '4-7', '8-14', '15+'].map(key => ({ key: key as '0', count: 0 })),
  },
  requests: { total: 0, byType: ALL_TYPES.map(type => ({ type, count: 0 })) },
  signups: { total: 0, byBucket: [] },
  // walk-sell-out-speed: additive fixture field only
  sellOut: { rows: [], total: 0, soldOutCount: 0, medianDays: null },
  // order-source-tracking: the 9th block's data; additive fixture field only
  sources: { channels: [], campaigns: [], campaignsTotal: 0, totalKopecks: 0, unknownOrders: 0, orders: 0, countingStartedOn: null },
})

const fullData = (): AnalyticsData => ({
  ...emptyData(),
  revenue: {
    totalKopecks: 1_250_000, orderCount: 5, missingPaidAt: 0,
    byBucket: [{ bucket: '2026-12-07', value: 1_250_000 }],
    needsReview: { count: 1, kopecks: 150_000 },
  },
  walkRevenue: {
    total: 60,
    rows: Array.from({ length: 50 }, (_, i) => ({ walkId: `w${i}`, title: `Прогулка ${i}`, status: 'ACTIVE' as const, kopecks: 10_000, units: 1 })),
  },
  fill: {
    total: 1,
    rows: [{ walkId: 'w1', title: 'Утро на Яузе', startsAt: '2026-12-10T05:00:00.000Z', capacity: 10, sold: 8, rate: 0.8 }],
  },
  abandonment: { paid: 6, notPaid: 4, inProgress: 2, rate: 0.4 },
})

const renderPage = async (params: Record<string, string> = {}) =>
  render(await resolveServerTree(AnalyticsPage({ searchParams: Promise.resolve(params) })))

const section = (name: string) => screen.getByRole('region', { name })

beforeEach(() => {
  vi.clearAllMocks()
  getAnalyticsMock.mockResolvedValue(emptyData())
})

describe('/admin/analytics — layout (SC-19)', () => {
  it('renders the heading and all eight sections', async () => {
    await renderPage()
    expect(screen.getByRole('heading', { level: 1, name: 'Аналитика' })).toBeInTheDocument()
    for (const name of SECTIONS) expect(section(name)).toBeInTheDocument()
  })

  it('passes the parsed range to getAnalytics', async () => {
    await renderPage({ from: '2026-12-01', to: '2026-12-31', granularity: 'month' })
    const [range] = getAnalyticsMock.mock.calls[0]
    expect(range).toMatchObject({ from: '2026-12-01', to: '2026-12-31', granularity: 'month' })
  })

  it('tells the admin when the range in the address was invalid and replaced', async () => {
    await renderPage({ from: 'garbage', to: '2026-12-31' })
    expect(screen.getByText(/период указан неверно/i)).toBeInTheDocument()
  })
})

describe('/admin/analytics — filter panel (SC-22, SC-23)', () => {
  const group = (name: string) => screen.getByRole('group', { name })
  const link = (name: string) => screen.getByRole('link', { name })
  const customDates = () => screen.getByText('Свои даты').closest('details') as HTMLDetailsElement

  it('period presets and step are one-click links in labelled groups; the current ones are marked', async () => {
    await renderPage()
    for (const name of ['7 дней', '30 дней', '90 дней', '12 месяцев', 'Всё время']) {
      expect(within(group('Период')).getByRole('link', { name })).toBeInTheDocument()
    }
    expect(within(group('Шаг')).getByRole('link', { name: 'По неделям' })).toHaveAttribute('aria-current', 'true')
    expect(link('30 дней')).toHaveAttribute('aria-current', 'true')
    expect(link('Всё время')).not.toHaveAttribute('aria-current')
    expect(link('Всё время')).toHaveAttribute('href', '/admin/analytics?period=all')
  })

  it('shows what is on screen: dates and step', async () => {
    await renderPage({ from: '2026-12-01', to: '2026-12-31', granularity: 'week' })
    expect(screen.getByText('Показано: 1 дек – 31 дек 2026, по неделям')).toBeInTheDocument()
  })

  it('all time: «Всё время» current, monthly step, status line, all-time range queried', async () => {
    await renderPage({ period: 'all' })
    expect(link('Всё время')).toHaveAttribute('aria-current', 'true')
    expect(link('По месяцам')).toHaveAttribute('aria-current', 'true')
    expect(screen.getByText('Показано: всё время, по месяцам')).toBeInTheDocument()
    const [range] = getAnalyticsMock.mock.calls[0]
    expect(range).toMatchObject({ allTime: true, from: null })
    expect(range.fromUtc.toISOString()).toBe('1970-01-01T00:00:00.000Z')
  })

  it('«Свои даты» is a closed <details> on a preset, with a GET form of filled dates, the step and «Показать»', async () => {
    await renderPage()
    expect(customDates().open).toBe(false)
    const form = within(customDates()).getByRole('button', { name: 'Показать' }).closest('form') as HTMLFormElement
    expect(form).toHaveAttribute('method', 'get')
    expect(within(form).getByLabelText('С')).toHaveAttribute('name', 'from')
    expect((within(form).getByLabelText('С') as HTMLInputElement).value).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect((within(form).getByLabelText('По') as HTMLInputElement).value).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(form.querySelector('input[type="hidden"][name="granularity"]')).toHaveValue('week')
    expect(form.querySelector('input[name="period"]')).toBeNull()
  })

  it('«Свои даты» opens by itself for a custom range and shows those dates', async () => {
    await renderPage({ from: '2026-12-01', to: '2026-12-31', granularity: 'month' })
    expect(customDates().open).toBe(true)
    expect(within(customDates()).getByLabelText('С')).toHaveValue('2026-12-01')
    expect(within(customDates()).getByLabelText('По')).toHaveValue('2026-12-31')
  })

  it('in all-time mode the date inputs are filled (no empty «dd----yyyy»)', async () => {
    await renderPage({ period: 'all' })
    expect((within(customDates()).getByLabelText('С') as HTMLInputElement).value).not.toBe('')
    expect((within(customDates()).getByLabelText('По') as HTMLInputElement).value).not.toBe('')
  })

  it('has no step <select> and no separate zone headings', async () => {
    await renderPage()
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /^За период/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'За всё время' })).not.toBeInTheDocument()
  })
})

describe('/admin/analytics — empty state (SC-14)', () => {
  it('every section shows its heading and the empty text; no NaN or Infinity', async () => {
    await renderPage()
    for (const name of SECTIONS) {
      expect(within(section(name)).getByRole('heading', { level: 2, name })).toBeInTheDocument()
      expect(within(section(name)).getByText(EMPTY_TEXT)).toBeInTheDocument()
    }
    expect(document.body.textContent).not.toMatch(/NaN|Infinity|undefined/)
  })
})

describe('/admin/analytics — content (SC-4, SC-6, SC-8, SC-12, SC-16)', () => {
  beforeEach(() => getAnalyticsMock.mockResolvedValue(fullData()))

  it('revenue shows the total, the «требуют проверки» line and the walks-only note', async () => {
    await renderPage()
    const s = within(section('Выручка'))
    expect(s.getAllByText(/12\s500 ₽/).length).toBeGreaterThan(0)
    expect(s.getByText(/требуют проверки: 1/i)).toBeInTheDocument()
    expect(s.getByText(/только продажи прогулок/i)).toBeInTheDocument()
    expect(s.getByText(/экспедиции и BirdID/)).toBeInTheDocument()
    expect(s.queryByRole('cell', { name: /^Экспедиции$/ })).not.toBeInTheDocument()
  })

  it('per-walk table shows at most 50 rows and «показаны 50 из 60»', async () => {
    await renderPage()
    const s = within(section('Выручка'))
    expect(s.getAllByText(/^Прогулка \d+$/)).toHaveLength(50)
    expect(s.getByText('показаны 50 из 60')).toBeInTheDocument()
  })

  it('fill rate shows the percent; abandonment shows 40% and «в процессе: 2»', async () => {
    await renderPage()
    expect(within(section('Заполняемость прогулок')).getByText('80%')).toBeInTheDocument()
    const ab = within(section('Незавершённые заказы'))
    expect(ab.getByText('40%')).toBeInTheDocument()
    expect(ab.getByText(/в процессе: 2/)).toBeInTheDocument()
  })

  it('requests show no response-time figure', async () => {
    await renderPage()
    expect(within(section('Заявки по типам')).queryByText(/время ответа|скорость|отвеча/i)).not.toBeInTheDocument()
  })
})

describe('/admin/analytics — «Как считается» in every section (SC-20)', () => {
  const KEY_FACTS: Record<(typeof SECTIONS)[number], RegExp[]> = {
    'Выручка': [/только оплаченные заказы/i, /по дате оплаты/i, /требуют проверки/i],
    'Заполняемость прогулок': [/оплаченных заказов/i, /вместимост/i],
    'Незавершённые заказы': [/по дате создания/i, /время на оплату ещё не вышло/i],
    'Типы билетов и бинокли': [/бинокл/i],
    'Повторные покупатели': [/медиан/i],
    'За сколько дней покупают': [/от оплаты до начала прогулки/i],
    'Заявки по типам': [/в любом статусе/i],
    'Новые пользователи': [/сотрудник/i, /удалённ/i],
  }

  it.each(SECTIONS)('«%s» has a <details> «Как считается» with its key facts', async (name) => {
    await renderPage()
    const el = section(name)
    const summary = within(el).getByText('Как считается')
    expect(summary.tagName).toBe('SUMMARY')
    const details = summary.closest('details')
    expect(details).not.toBeNull()
    const text = (details?.textContent ?? '').replace('Как считается', '').trim()
    expect(text.length).toBeGreaterThan(0)
    for (const fact of KEY_FACTS[name]) expect(text).toMatch(fact)
  })
})

describe('/admin/analytics — access (SC-18)', () => {
  it('the admin layout refuses a USER session', async () => {
    authMock.mockResolvedValue({ user: { id: 'u', role: 'USER', name: 'U' } })
    await expect(AdminLayout({ children: null })).rejects.toThrow('NEXT_NOT_FOUND')
  })

  it('the page relies on the layout guard (no own auth call)', () => {
    const src = readFileSync(join(process.cwd(), 'app/admin/analytics/page.tsx'), 'utf8')
    expect(src).not.toMatch(/\bauth\(\)/)
  })
})

describe('/admin/analytics — server-only, no inline styles, mobile-first (SC-19)', () => {
  const dir = join(process.cwd(), 'app/admin/analytics')
  const files = () => readdirSync(dir)

  it('no component file is a client component or uses inline style', () => {
    const tsx = files().filter(f => f.endsWith('.tsx'))
    expect(tsx).toContain('page.tsx')
    for (const f of tsx) {
      const src = readFileSync(join(dir, f), 'utf8')
      expect(src, f).not.toMatch(/['"]use client['"]/)
      expect(src, f).not.toMatch(/style=\{/)
    }
  })

  it('CSS uses no max-width media queries and wraps tables for horizontal scroll', () => {
    const css = files().filter(f => f.endsWith('.css')).map(f => readFileSync(join(dir, f), 'utf8')).join('\n')
    expect(css).not.toMatch(/@media[^{]*max-width/)
    expect(css).toMatch(/overflow-x:\s*auto/)
  })
})
