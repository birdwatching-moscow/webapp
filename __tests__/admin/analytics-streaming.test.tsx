import { describe, it, expect, vi, beforeEach } from 'vitest'
import { Suspense, type ReactNode } from 'react'
import { render, screen } from '@testing-library/react'
import { findAll, ofType, contains, textOf, withTimeout, type TreeElement } from './helpers/elementTree'

const { getAnalyticsMock } = vi.hoisted(() => ({ getAnalyticsMock: vi.fn() }))

vi.mock('@/lib/admin/analytics/queries', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/admin/analytics/queries')>()),
  getAnalytics: getAnalyticsMock,
}))
vi.mock('@/lib/prisma', () => ({ prisma: {} }))

import AnalyticsPage from '@/app/admin/analytics/page'
import { AnalyticsSections } from '@/app/admin/analytics/AnalyticsSections'
import { AnalyticsLoading, LOADING_TEXT } from '@/app/admin/analytics/AnalyticsLoading'
import { AnalyticsFilter } from '@/app/admin/analytics/AnalyticsFilter'

const SHELL_TIMEOUT_MS = 1000
const NEVER = () => new Promise<never>(() => {})

const shell = (params: Record<string, string> = {}) =>
  withTimeout(
    Promise.resolve(AnalyticsPage({ searchParams: Promise.resolve(params) })),
    SHELL_TIMEOUT_MS,
    'analytics shell',
  )

const sectionsBoundary = (tree: ReactNode): TreeElement => {
  const found = findAll(tree, el => el.type === Suspense && contains(el, ofType(AnalyticsSections)))
  expect(found).toHaveLength(1)
  return found[0].el
}

beforeEach(() => {
  vi.clearAllMocks()
  getAnalyticsMock.mockImplementation(NEVER)
})

describe('analytics — the filter shows at once, the figures stream in (SC-24)', () => {
  it('the shell renders the heading and filter without waiting for the data', async () => {
    const tree = await shell({ period: 'all' })
    expect(findAll(tree, ofType('h1')).map(h => textOf(h.el))).toContain('Аналитика')
    expect(findAll(tree, ofType(AnalyticsFilter))).toHaveLength(1)
    expect(getAnalyticsMock).not.toHaveBeenCalled()
  })

  it('the 8 sections sit in a Suspense whose fallback is the loading state', async () => {
    const boundary = sectionsBoundary(await shell())
    expect((boundary.props.fallback as TreeElement).type).toBe(AnalyticsLoading)
  })

  it('the boundary key changes with the period or step, so the loading state shows on every switch', async () => {
    const key = async (params: Record<string, string>) => sectionsBoundary(await shell(params)).key
    const thirtyDays = await key({ from: '2026-11-22', to: '2026-12-21', granularity: 'week' })
    expect(await key({ period: 'all' })).not.toBe(thirtyDays)
    expect(await key({ from: '2026-11-22', to: '2026-12-21', granularity: 'month' })).not.toBe(thirtyDays)
    expect(await key({ granularity: 'week', to: '2026-12-21', from: '2026-11-22' })).toBe(thirtyDays)
  })
})

describe('AnalyticsLoading (SC-24)', () => {
  it('shows a visible «Считаем цифры…» message, announced to screen readers, with placeholders', () => {
    expect(LOADING_TEXT).toBe('Считаем цифры за выбранный период…')
    const { container } = render(<AnalyticsLoading />)
    expect(screen.getByRole('status')).toHaveTextContent(LOADING_TEXT)
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull()
  })
})
