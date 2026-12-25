import { describe, it, expect, vi, beforeEach } from 'vitest'
import ExcelJS from 'exceljs'
import { NextRequest } from 'next/server'

// Excel exports show date AND time («ДД.ММ.ГГГГ, ЧЧ:ММ»), in the admin's time zone (`tz`, sent by
// ExportButton), falling back to Moscow — the format the users export already uses.

const { authMock, prismaMock } = vi.hoisted(() => ({
  authMock: vi.fn(),
  prismaMock: { request: { findMany: vi.fn() }, walk: { findMany: vi.fn() } },
}))

vi.mock('@/lib/auth', () => ({ auth: authMock }))
vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))

import { GET as exportRequests } from '@/app/api/admin/requests/export/route'
import { GET as exportWalks } from '@/app/api/admin/walks/export/route'

const REQUEST = {
  id: 'r1', type: 'QUESTION', status: 'OPEN', name: 'Анна', email: 'anna@example.com',
  message: 'Вопрос', createdAt: new Date('2026-12-25T10:30:00Z'), expedition: null,
}

const WALK = {
  id: 'w1', slug: 'utki', status: 'ACTIVE', title: 'Утки', subtitle: null, description: 'd',
  startsAt: new Date('2026-12-14T07:00:00Z'), endsAt: new Date('2026-12-14T09:45:00Z'), location: 'Парк',
  guide: { name: 'Алексей' }, priceKopecks: 50000, capacity: 10,
  coverPhotoUrl: 'https://x/y.jpg', galleryUrl: null, publishedAt: new Date('2026-12-02T21:05:00Z'),
  createdAt: new Date('2026-12-01T07:00:00Z'), ticketTypes: [],
}

/** The first data row as { header: value }. */
async function firstRow(res: Response): Promise<Record<string, unknown>> {
  const { b64 } = await res.json() as { b64: string }
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(Buffer.from(b64, 'base64') as unknown as ExcelJS.Buffer)
  const ws = wb.worksheets[0]
  const header = (ws.getRow(1).values as unknown[]).slice(1) as string[]
  const values = (ws.getRow(2).values as unknown[]).slice(1)
  return Object.fromEntries(header.map((h, i) => [h, values[i]]))
}

const requestsRow = (query = '') =>
  exportRequests(new NextRequest(`http://localhost/api/admin/requests/export${query ? `?${query}` : ''}`)).then(firstRow)

const walksRow = (query = '') =>
  exportWalks(new NextRequest(`http://localhost/api/admin/walks/export${query ? `?${query}` : ''}`)).then(firstRow)

beforeEach(() => {
  vi.clearAllMocks()
  authMock.mockResolvedValue({ user: { id: 'a-1', role: 'ADMIN' } })
  prismaMock.request.findMany.mockResolvedValue([REQUEST])
  prismaMock.walk.findMany.mockResolvedValue([WALK])
})

describe('requests export — «Дата» has the time', () => {
  it('shows date and time in the admin’s time zone', async () => {
    expect((await requestsRow('tz=Europe/Moscow'))['Дата']).toBe('25.12.2026, 13:30')
    expect((await requestsRow('tz=America/New_York'))['Дата']).toBe('25.12.2026, 05:30')
  })

  it.each(['', 'tz=Not/AZone'])('falls back to Moscow time for «%s»', async (query) => {
    expect((await requestsRow(query))['Дата']).toBe('25.12.2026, 13:30')
  })
})

describe('walks export — date columns have the time', () => {
  it('«Начало», «Окончание», «Опубликовано», «Создано» show date and time', async () => {
    const row = await walksRow('tz=Europe/Moscow')
    expect(row['Начало']).toBe('14.12.2026, 10:00')
    expect(row['Окончание']).toBe('14.12.2026, 12:45')
    expect(row['Опубликовано']).toBe('03.12.2026, 00:05')
    expect(row['Создано']).toBe('01.12.2026, 10:00')
  })

  it('uses the admin’s time zone, and Moscow without one', async () => {
    expect((await walksRow('tz=America/New_York'))['Начало']).toBe('14.12.2026, 02:00')
    expect((await walksRow())['Начало']).toBe('14.12.2026, 10:00')
  })
})
