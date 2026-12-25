import { describe, it, expect, vi, beforeEach } from 'vitest'
import ExcelJS from 'exceljs'
import { NextRequest } from 'next/server'

const { authMock, prismaMock } = vi.hoisted(() => ({
  authMock: vi.fn(),
  prismaMock: { user: { findMany: vi.fn() } },
}))

vi.mock('@/lib/auth', () => ({ auth: authMock }))
vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))

import { GET } from '@/app/api/admin/users/export/route'

const ADMIN = { user: { id: 'a-1', role: 'ADMIN' } }

const ROWS = [
  {
    email: 'anna@test.com', name: 'Анна', role: 'USER',
    blockedAt: null, createdAt: new Date('2026-12-08T22:30:00Z'),
  },
  {
    email: 'boris@test.com', name: 'Борис', role: 'ADMIN',
    blockedAt: new Date('2026-12-09T10:00:00Z'), createdAt: new Date('2026-01-15T09:05:00Z'),
  },
]

const call = (query = '') =>
  GET(new NextRequest(`http://localhost/api/admin/users/export${query ? `?${query}` : ''}`))

async function readSheet(res: Response) {
  const { b64, filename } = await res.json() as { b64: string; filename: string }
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(Buffer.from(b64, 'base64') as unknown as ExcelJS.Buffer)
  const ws = wb.worksheets[0]
  const rows: unknown[][] = []
  ws.eachRow(row => rows.push((row.values as unknown[]).slice(1)))
  return { filename, rows }
}

beforeEach(() => {
  vi.clearAllMocks()
  authMock.mockResolvedValue(ADMIN)
  prismaMock.user.findMany.mockResolvedValue(ROWS)
})

describe('GET /api/admin/users/export — access', () => {
  it('403 without a session', async () => {
    authMock.mockResolvedValue(null)
    expect((await call()).status).toBe(403)
    expect(prismaMock.user.findMany).not.toHaveBeenCalled()
  })

  it('403 for a USER', async () => {
    authMock.mockResolvedValue({ user: { id: 'u-1', role: 'USER' } })
    expect((await call()).status).toBe(403)
    expect(prismaMock.user.findMany).not.toHaveBeenCalled()
  })

  it.each(['ADMIN', 'SUPERADMIN'])('200 for %s', async (role) => {
    authMock.mockResolvedValue({ user: { id: 'x', role } })
    expect((await call()).status).toBe(200)
  })
})

describe('GET /api/admin/users/export — filters', () => {
  it('no params → all non-deleted users', async () => {
    await call()
    expect(prismaMock.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { deletedAt: null } })
    )
  })

  it('applies the tab and search from the page', async () => {
    await call('tab=blocked&q=anna')
    expect(prismaMock.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          deletedAt: null,
          blockedAt: { not: null },
          OR: [
            { email: { contains: 'anna', mode: 'insensitive' } },
            { name:  { contains: 'anna', mode: 'insensitive' } },
          ],
        },
      })
    )
  })

  it('ignores the search on a tab without search', async () => {
    await call('tab=SUPERADMIN&q=anna')
    expect(prismaMock.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { deletedAt: null, role: 'SUPERADMIN' } })
    )
  })

  it('selects only the exported columns (no password hash or session data)', async () => {
    await call()
    expect(prismaMock.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        select: { email: true, name: true, role: true, blockedAt: true, createdAt: true },
      })
    )
  })
})

describe('GET /api/admin/users/export — workbook', () => {
  it('names the file users-<date>.xlsx', async () => {
    const { filename } = await readSheet(await call())
    expect(filename).toMatch(/^users-\d{4}-\d{2}-\d{2}\.xlsx$/)
  })

  it('has a header row and one row per user; the date is a real Excel date in the viewer’s local time', async () => {
    const { rows } = await readSheet(await call('tz=Europe/Moscow'))
    expect(rows[0]).toEqual(['Email', 'Имя', 'Роль', 'Статус', 'Дата регистрации'])
    expect(rows.slice(1)).toEqual([
      ['anna@test.com', 'Анна', 'USER', 'Активен', new Date('2026-12-09T01:30:00Z')],
      ['boris@test.com', 'Борис', 'ADMIN', 'Заблокирован', new Date('2026-01-15T12:05:00Z')],
    ])
  })

  it('formats registration time in the viewer’s time zone', async () => {
    const { rows } = await readSheet(await call('tz=America/New_York'))
    expect(rows[1][4]).toEqual(new Date('2026-12-08T17:30:00Z'))
  })

  it('falls back to Moscow time for a missing or invalid time zone', async () => {
    for (const query of ['', 'tz=Not/AZone']) {
      const { rows } = await readSheet(await call(query))
      expect(rows[1][4]).toEqual(new Date('2026-12-09T01:30:00Z'))
    }
  })
})
