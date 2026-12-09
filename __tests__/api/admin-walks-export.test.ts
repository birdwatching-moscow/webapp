import { describe, it, expect, vi, beforeEach } from 'vitest'
import ExcelJS from 'exceljs'
import { NextRequest } from 'next/server'

const { authMock, prismaMock } = vi.hoisted(() => ({
  authMock: vi.fn(),
  prismaMock: { walk: { findMany: vi.fn() } },
}))

vi.mock('@/lib/auth', () => ({ auth: authMock }))
vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))

import { GET } from '@/app/api/admin/walks/export/route'

const WALK = {
  id: 'w1', slug: 'utki', status: 'ACTIVE', title: 'Утки', subtitle: null, description: 'd',
  startsAt: new Date('2026-12-14T07:00:00Z'), endsAt: null, location: 'Парк',
  guide: { name: 'Алексей' }, priceKopecks: 50000, capacity: 10,
  coverPhotoUrl: 'https://x/y.jpg', galleryUrl: null, publishedAt: null,
  createdAt: new Date('2026-12-01T07:00:00Z'), ticketTypes: [],
}

const EXPECTED_HEADERS = [
  'ID', 'Slug', 'Статус', 'Название', 'Подзаголовок', 'Описание', 'Начало', 'Окончание', 'Локация',
  'Гид', 'Цена (коп.)', 'Мест всего', 'Обложка URL', 'Галерея URL', 'Опубликовано', 'Создано', 'Типы билетов',
]

async function headers(res: Response): Promise<unknown[]> {
  const { b64 } = await res.json() as { b64: string }
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(Buffer.from(b64, 'base64') as unknown as ExcelJS.Buffer)
  return (wb.worksheets[0].getRow(1).values as unknown[]).slice(1)
}

beforeEach(() => {
  vi.clearAllMocks()
  authMock.mockResolvedValue({ user: { id: 'a-1', role: 'ADMIN' } })
  prismaMock.walk.findMany.mockResolvedValue([WALK])
})

describe('walks Excel export (SC5)', () => {
  it('has no email subject/body columns and keeps the other columns in order', async () => {
    const res = await GET(new NextRequest('http://localhost/api/admin/walks/export'))
    expect(res.status).toBe(200)
    const row = await headers(res)
    expect(row).not.toContain('Тема письма')
    expect(row).not.toContain('Текст письма')
    expect(row).toEqual(EXPECTED_HEADERS)
  })
})
