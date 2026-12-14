import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'

// The admin walk list shows dates and times in Moscow time, like the form and the public site,
// whatever time zone the server renders in.

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: { walk: { findMany: vi.fn(), count: vi.fn() } },
}))

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/admin/walks',
  useSearchParams: () => new URLSearchParams(),
}))

import { WalksSection } from '@/app/admin/walks/WalksSection'

const walkRow = (startsAt: string, endsAt: string | null) => ({
  id: 'walk-1', title: 'Утки на прудах',
  startsAt: new Date(startsAt), endsAt: endsAt ? new Date(endsAt) : null,
  status: 'ACTIVE', capacity: 10, createdBy: null,
  updatedAt: new Date('2026-12-01T00:00:00Z'), updatedBy: null,
  _count: { tickets: 0 }, guide: { name: 'Анна' },
})

const renderList = async (startsAt: string, endsAt: string | null) => {
  prismaMock.walk.count.mockResolvedValue(1)
  prismaMock.walk.findMany.mockResolvedValue([walkRow(startsAt, endsAt)])
  render(await WalksSection({ params: { tab: 'all' } }))
}

const originalTz = process.env.TZ
beforeEach(() => {
  vi.clearAllMocks()
  process.env.TZ = 'UTC'
})
afterEach(() => { process.env.TZ = originalTz })

describe('admin walk list — Moscow time', () => {
  it('shows 06:00–08:30 UTC as 09:00–11:30', async () => {
    await renderList('2027-01-15T06:00:00Z', '2027-01-15T08:30:00Z')
    expect(screen.getByText(/09:00/)).toBeInTheDocument()
    expect(screen.getByText(/11:30/)).toBeInTheDocument()
    expect(screen.queryByText(/06:00/)).toBeNull()
  })

  it('shows the Moscow date when UTC is still on the previous day', async () => {
    await renderList('2027-01-14T22:30:00Z', null)
    expect(screen.getByText(/15 янв/)).toBeInTheDocument()
    expect(screen.getByText(/01:30/)).toBeInTheDocument()
  })
})
