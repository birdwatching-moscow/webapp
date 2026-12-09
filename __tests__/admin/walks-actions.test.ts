import { describe, it, expect, vi, beforeEach } from 'vitest'

const { authMock, walkMock, ticketMock, ticketTypeMock, $transactionMock } = vi.hoisted(() => {
  const $transactionMock = vi.fn((ops: unknown[]) => Promise.all(ops))
  return {
    authMock: vi.fn(),
    walkMock: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
    ticketMock: { count: vi.fn() },
    ticketTypeMock: { deleteMany: vi.fn().mockResolvedValue({}), createMany: vi.fn().mockResolvedValue({}) },
    $transactionMock,
  }
})

vi.mock('@/lib/auth', () => ({ auth: authMock }))
vi.mock('@/lib/prisma', () => ({
  prisma: { walk: walkMock, ticket: ticketMock, ticketType: ticketTypeMock, $transaction: $transactionMock },
}))

import {
  updateWalkFull,
  createWalkFull,
  copyWalk,
  cancelWalk,
  publishWalk,
  deleteWalk,
  reactivateWalk,
} from '@/app/admin/walks/_actions'
import { EventStatus } from '@/generated/prisma/client'

const ADMIN_SESSION = { user: { id: 'u1', role: 'ADMIN' as const, name: 'Admin' } }
const FUTURE = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
const PAST = new Date(Date.now() - 60 * 60 * 1000).toISOString()

beforeEach(() => {
  vi.clearAllMocks()
  authMock.mockResolvedValue(ADMIN_SESSION)
})

describe('publishWalk', () => {
  it('throws "Прогулка уже опубликована" when status is already ACTIVE', async () => {
    walkMock.findFirst.mockResolvedValue({ id: 'walk-1', status: EventStatus.ACTIVE })
    await expect(publishWalk('walk-1')).rejects.toThrow('Прогулка уже опубликована')
  })
})

describe('deleteWalk', () => {
  it('throws when ticket count is greater than 0', async () => {
    walkMock.findFirst.mockResolvedValue({ id: 'walk-1', status: EventStatus.DRAFT })
    ticketMock.count.mockResolvedValue(1)
    await expect(deleteWalk('walk-1')).rejects.toThrow(/проданными билетами/)
  })

  it('calls walk.update with status DELETED when no tickets sold', async () => {
    walkMock.findFirst.mockResolvedValue({ id: 'walk-1', status: EventStatus.DRAFT })
    ticketMock.count.mockResolvedValue(0)
    walkMock.update.mockResolvedValue({ id: 'walk-1', status: 'DELETED' })
    await deleteWalk('walk-1')
    expect(walkMock.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'DELETED' }),
      })
    )
  })
})

describe('cancelWalk', () => {
  it('throws when walk status is not ACTIVE', async () => {
    walkMock.findFirst.mockResolvedValue({ id: 'walk-1', status: EventStatus.DRAFT })
    await expect(cancelWalk('walk-1')).rejects.toThrow()
  })

  it('calls walk.update with CANCELLED when walk is ACTIVE', async () => {
    walkMock.findFirst.mockResolvedValue({ id: 'walk-1', status: EventStatus.ACTIVE })
    walkMock.update.mockResolvedValue({ id: 'walk-1', status: EventStatus.CANCELLED })
    await cancelWalk('walk-1')
    expect(walkMock.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: EventStatus.CANCELLED }) })
    )
  })
})

describe('reactivateWalk', () => {
  it('throws when walk status is not CANCELLED', async () => {
    walkMock.findFirst.mockResolvedValue({ id: 'walk-1', status: EventStatus.DRAFT, startsAt: new Date(FUTURE) })
    await expect(reactivateWalk('walk-1')).rejects.toThrow('Прогулка не отменена')
  })

  it('throws when start time is in the past', async () => {
    walkMock.findFirst.mockResolvedValue({ id: 'walk-1', status: EventStatus.CANCELLED, startsAt: new Date(PAST) })
    await expect(reactivateWalk('walk-1')).rejects.toThrow(/время прогулки уже прошло/)
  })

  it('sets status to ACTIVE when CANCELLED and start time is in the future', async () => {
    walkMock.findFirst.mockResolvedValue({ id: 'walk-1', status: EventStatus.CANCELLED, startsAt: new Date(FUTURE) })
    walkMock.update.mockResolvedValue({})
    await reactivateWalk('walk-1')
    expect(walkMock.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: EventStatus.ACTIVE }) })
    )
  })
})


const FULL_PAYLOAD = {
  title: 'Утки на пруду',
  subtitle: 'Осенний маршрут',
  description: 'Описание',
  startsAt: FUTURE,
  endsAt: FUTURE,
  location: 'Парк',
  coverPhotoUrl: 'https://example.com/cover.jpg',
  guideId: 1,
  reminderDaysBefore: 3,
  ticketTypes: [
    { name: 'Стандартный', priceKopecks: 50000, capacity: 10 },
  ],
}

describe('updateWalkFull — permissions', () => {
  it('throws "Недостаточно прав" when unauthenticated', async () => {
    authMock.mockResolvedValue(null)
    await expect(updateWalkFull('walk-1', FULL_PAYLOAD)).rejects.toThrow('Недостаточно прав')
  })
})

const DROPPED_EMAIL_FIELDS = ['purchaseEmailSubject', 'purchaseEmailBody', 'emailSubject', 'emailBody']

const writtenData = (mock: ReturnType<typeof vi.fn>) =>
  (mock.mock.calls[0][0] as { data: Record<string, unknown> }).data

describe('walk actions — email fields removed, reminderDaysBefore kept (SC4)', () => {
  beforeEach(() => {
    walkMock.update.mockResolvedValue({ id: 'walk-1' })
    walkMock.create.mockResolvedValue({ id: 'walk-2' })
    ticketTypeMock.deleteMany.mockResolvedValue({})
    ticketTypeMock.createMany.mockResolvedValue({})
  })

  it('updateWalkFull persists reminderDaysBefore and writes no email fields', async () => {
    await updateWalkFull('walk-1', FULL_PAYLOAD)
    const data = writtenData(walkMock.update)
    expect(data.reminderDaysBefore).toBe(3)
    for (const f of DROPPED_EMAIL_FIELDS) expect(data).not.toHaveProperty(f)
  })

  it('createWalkFull persists reminderDaysBefore and writes no email fields', async () => {
    walkMock.findFirst.mockResolvedValue(null)
    await createWalkFull(FULL_PAYLOAD)
    const data = writtenData(walkMock.create)
    expect(data.reminderDaysBefore).toBe(3)
    for (const f of DROPPED_EMAIL_FIELDS) expect(data).not.toHaveProperty(f)
  })

  it('copyWalk copies reminderDaysBefore and writes no email fields', async () => {
    walkMock.findFirst
      .mockResolvedValueOnce({
        id: 'walk-1', title: 'Утки', subtitle: null, description: 'd', startsAt: new Date(FUTURE), endsAt: null,
        location: 'Парк', coverPhotoUrl: 'https://x/y.jpg', priceKopecks: 0, capacity: 0, guideId: 1,
        reminderDaysBefore: 4, ticketDateTime: null, meetingPoint: null, directions: null, accompaniment: null,
        importantInfo: null, ticketTypes: [],
      })
      .mockResolvedValue(null)
    await copyWalk('walk-1')
    const data = writtenData(walkMock.create)
    expect(data.reminderDaysBefore).toBe(4)
    for (const f of DROPPED_EMAIL_FIELDS) expect(data).not.toHaveProperty(f)
  })
})

describe('updateWalkFull — guide relation', () => {
  beforeEach(() => {
    walkMock.update.mockResolvedValue({ id: 'walk-1' })
    ticketTypeMock.deleteMany.mockResolvedValue({})
    ticketTypeMock.createMany.mockResolvedValue({})
  })

  it('uses guide: { connect } instead of raw guideId', async () => {
    await updateWalkFull('walk-1', FULL_PAYLOAD)
    expect(walkMock.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ guide: { connect: { id: 1 } } }),
      })
    )
    // Raw guideId must not appear directly in the payload
    const call = walkMock.update.mock.calls[0][0]
    expect(call.data).not.toHaveProperty('guideId')
  })

})

describe('updateWalkFull — ticket types', () => {
  beforeEach(() => {
    walkMock.update.mockResolvedValue({ id: 'walk-1' })
    ticketTypeMock.deleteMany.mockResolvedValue({})
    ticketTypeMock.createMany.mockResolvedValue({})
  })

  it('deletes existing ticket types then creates new ones in a transaction', async () => {
    await updateWalkFull('walk-1', FULL_PAYLOAD)
    expect(ticketTypeMock.deleteMany).toHaveBeenCalledWith({ where: { walkId: 'walk-1' } })
    expect(ticketTypeMock.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.arrayContaining([
          expect.objectContaining({ walkId: 'walk-1', name: 'Стандартный', priceKopecks: 50000, capacity: 10 }),
        ]),
      })
    )
  })

  it('calculates total capacity as sum of all ticket types', async () => {
    const payload = {
      ...FULL_PAYLOAD,
      ticketTypes: [
        { name: 'Взрослый', priceKopecks: 50000, capacity: 8 },
        { name: 'Детский', priceKopecks: 25000, capacity: 4 },
      ],
    }
    await updateWalkFull('walk-1', payload)
    expect(walkMock.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ capacity: 12 }),
      })
    )
  })

  it('uses first ticket type price as priceKopecks on the walk', async () => {
    await updateWalkFull('walk-1', FULL_PAYLOAD)
    expect(walkMock.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ priceKopecks: 50000 }),
      })
    )
  })
})
