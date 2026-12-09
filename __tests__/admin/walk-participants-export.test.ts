import { describe, it, expect, vi, beforeEach } from 'vitest'
import ExcelJS from 'exceljs'

const { authMock, prismaMock } = vi.hoisted(() => ({
  authMock: vi.fn(),
  prismaMock: { walk: { findFirst: vi.fn() }, ticket: { findMany: vi.fn() } },
}))

vi.mock('@/lib/auth', () => ({ auth: authMock }))
vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))

import { exportWalkParticipants } from '@/app/admin/walks/_actions'
import { ORDER_STATUS_LABELS } from '@/lib/orderStatus'

const ticket = (status: string) => ({
  createdAt: new Date('2026-12-01T10:00:00Z'),
  hasBinoculars: null,
  user: { name: 'Анна', email: 'anna@test.com' },
  order: { status, paidAt: null, orderItems: [{ unitPriceKopecks: 150000 }] },
})

beforeEach(() => {
  vi.clearAllMocks()
  authMock.mockResolvedValue({ user: { id: 'a', role: 'ADMIN' } })
  prismaMock.walk.findFirst.mockResolvedValue({ title: 'Лесная прогулка', startsAt: new Date('2026-12-20T07:00:00Z') })
})

describe('exportWalkParticipants — status column', () => {
  it('uses the shared order status labels for every status', async () => {
    const statuses = Object.keys(ORDER_STATUS_LABELS)
    prismaMock.ticket.findMany.mockResolvedValue(statuses.map(ticket))

    const { b64 } = await exportWalkParticipants('walk-1', 'Europe/Moscow')
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(Buffer.from(b64, 'base64') as unknown as ExcelJS.Buffer)
    const ws = wb.worksheets[0]
    const statusColumn = ws.getColumn(3).values.slice(2)

    expect(statusColumn).toEqual(Object.values(ORDER_STATUS_LABELS))
  })
})
