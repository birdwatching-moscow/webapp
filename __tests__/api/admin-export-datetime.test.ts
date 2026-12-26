import { describe, it, expect, vi, beforeEach } from 'vitest'
import ExcelJS from 'exceljs'
import { NextRequest } from 'next/server'

// Admin Excel exports write real Excel dates (sortable, filterable), formatted «dd.mm.yyyy hh:mm».
// Excel has no time zones, so a cell holds the admin's local wall-clock time (`tz`, sent by
// ExportButton; Moscow when missing or unknown). exceljs reads such a cell back as that wall-clock
// time in UTC: Moscow 13:30 → Date('…T13:30:00Z').

const { authMock, prismaMock } = vi.hoisted(() => ({
  authMock: vi.fn(),
  prismaMock: {
    request: { findMany: vi.fn() },
    walk: { findMany: vi.fn(), findFirst: vi.fn() },
    user: { findMany: vi.fn() },
    ticket: { findMany: vi.fn() },
  },
}))

vi.mock('@/lib/auth', () => ({ auth: authMock }))
vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))

import { GET as exportRequests } from '@/app/api/admin/requests/export/route'
import { GET as exportWalks } from '@/app/api/admin/walks/export/route'
import { GET as exportUsers } from '@/app/api/admin/users/export/route'
import { exportWalkParticipants } from '@/app/admin/walks/_actions'

const DATE_TIME_FORMAT = 'dd.mm.yyyy hh:mm'

const REQUEST = {
  id: 'r1', type: 'CERTIFICATE', status: 'OPEN', name: 'Анна', email: 'anna@example.com',
  message: 'Вопрос', createdAt: new Date('2026-12-25T10:30:00Z'), expedition: null,
}

const WALK = {
  id: 'w1', slug: 'utki', status: 'ACTIVE', title: 'Утки', subtitle: null, description: 'd',
  startsAt: new Date('2026-12-14T07:00:00Z'), endsAt: new Date('2026-12-14T09:45:00Z'), location: 'Парк',
  guide: { name: 'Алексей' }, priceKopecks: 50000, capacity: 10,
  coverPhotoUrl: 'https://x/y.jpg', galleryUrl: null, publishedAt: new Date('2026-12-02T21:05:00Z'),
  createdAt: new Date('2026-12-01T07:00:00Z'), ticketTypes: [],
}

const USER = { email: 'anna@test.com', name: 'Анна', role: 'USER', blockedAt: null, createdAt: new Date('2026-12-08T22:30:00Z') }

const TICKET = {
  createdAt: new Date('2026-12-01T10:00:00Z'),
  hasBinoculars: null,
  user: { name: 'Анна', email: 'anna@test.com' },
  order: { status: 'PAID', paidAt: new Date('2026-12-02T15:20:00Z'), orderItems: [{ unitPriceKopecks: 150000 }] },
}

type Cell = { value: unknown; numFmt: string | undefined }

/** First data row: header → { value, numFmt }. Headers are matched by prefix, e.g. «Дата покупки (…)». */
async function readFirstRow(b64: string): Promise<(header: string) => Cell> {
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(Buffer.from(b64, 'base64') as unknown as ExcelJS.Buffer)
  const ws = wb.worksheets[0]
  const headers = (ws.getRow(1).values as unknown[]).slice(1) as string[]
  return (header: string) => {
    const index = headers.findIndex(h => h.startsWith(header))
    expect(index, `column «${header}»`).toBeGreaterThanOrEqual(0)
    const cell = ws.getRow(2).getCell(index + 1)
    return { value: cell.value, numFmt: cell.numFmt }
  }
}

const viaRoute = (get: (req: NextRequest) => Promise<Response>, path: string) => async (query = '') => {
  const res = await get(new NextRequest(`http://localhost/api/admin/${path}/export${query ? `?${query}` : ''}`))
  const { b64 } = await res.json() as { b64: string }
  return readFirstRow(b64)
}

const requestsRow = viaRoute(exportRequests, 'requests')
const walksRow = viaRoute(exportWalks, 'walks')
const usersRow = viaRoute(exportUsers, 'users')
const participantsRow = async (tz?: string) => readFirstRow((await exportWalkParticipants('walk-1', tz)).b64)

/** A real Excel date showing `wallClock` («2026-12-25T13:30»), formatted with date and time. */
const expectExcelDate = (cell: Cell, wallClock: string) => {
  expect(cell.value).toBeInstanceOf(Date)
  expect((cell.value as Date).toISOString()).toBe(`${wallClock}:00.000Z`)
  expect(cell.numFmt).toBe(DATE_TIME_FORMAT)
}

beforeEach(() => {
  vi.clearAllMocks()
  authMock.mockResolvedValue({ user: { id: 'a-1', role: 'ADMIN' } })
  prismaMock.request.findMany.mockResolvedValue([REQUEST])
  prismaMock.walk.findMany.mockResolvedValue([WALK])
  prismaMock.user.findMany.mockResolvedValue([USER])
  prismaMock.walk.findFirst.mockResolvedValue({ title: 'Утки', startsAt: WALK.startsAt })
  prismaMock.ticket.findMany.mockResolvedValue([TICKET])
})

describe('requests export — «Дата»', () => {
  it('is a real date in the admin’s time zone', async () => {
    expectExcelDate((await requestsRow('tz=Europe/Moscow'))('Дата'), '2026-12-25T13:30')
    expectExcelDate((await requestsRow('tz=America/New_York'))('Дата'), '2026-12-25T05:30')
  })

  it.each(['', 'tz=Not/AZone'])('falls back to Moscow time for «%s»', async (query) => {
    expectExcelDate((await requestsRow(query))('Дата'), '2026-12-25T13:30')
  })
})

describe('walks export — date columns', () => {
  it('«Начало», «Окончание», «Опубликовано», «Создано» are real dates', async () => {
    const cell = await walksRow('tz=Europe/Moscow')
    expectExcelDate(cell('Начало'), '2026-12-14T10:00')
    expectExcelDate(cell('Окончание'), '2026-12-14T12:45')
    expectExcelDate(cell('Опубликовано'), '2026-12-03T00:05')
    expectExcelDate(cell('Создано'), '2026-12-01T10:00')
  })

  it('uses the admin’s time zone, and Moscow without one', async () => {
    expectExcelDate((await walksRow('tz=America/New_York'))('Начало'), '2026-12-14T02:00')
    expectExcelDate((await walksRow())('Начало'), '2026-12-14T10:00')
  })
})

describe('users export — «Дата регистрации»', () => {
  it('is a real date in the admin’s time zone, Moscow by default', async () => {
    expectExcelDate((await usersRow('tz=America/New_York'))('Дата регистрации'), '2026-12-08T17:30')
    expectExcelDate((await usersRow())('Дата регистрации'), '2026-12-09T01:30')
  })
})

describe('walk participants export — «Дата покупки»', () => {
  it('is a real date in the admin’s time zone', async () => {
    expectExcelDate((await participantsRow('Europe/Moscow'))('Дата покупки'), '2026-12-02T18:20')
  })
})
