import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const { authMock, walkMock, ticketMock, ticketTypeMock, $executeRawMock, $transactionMock } = vi.hoisted(() => {
  const walkMock = { findFirst: vi.fn(), create: vi.fn(), update: vi.fn() }
  const ticketMock = { count: vi.fn() }
  const ticketTypeMock = { deleteMany: vi.fn().mockResolvedValue({}), createMany: vi.fn().mockResolvedValue({}) }
  const $executeRawMock = vi.fn().mockResolvedValue(1)
  // The interactive form gets the same mocks as its tx client; the array form runs the queued ops.
  const tx = { walk: walkMock, ticket: ticketMock, ticketType: ticketTypeMock, $executeRaw: $executeRawMock }
  const $transactionMock = vi.fn((arg: unknown) =>
    typeof arg === 'function' ? (arg as (t: typeof tx) => Promise<unknown>)(tx) : Promise.all(arg as unknown[]),
  )
  return { authMock: vi.fn(), walkMock, ticketMock, ticketTypeMock, $executeRawMock, $transactionMock }
})

vi.mock('@/lib/auth', () => ({ auth: authMock }))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    walk: walkMock, ticket: ticketMock, ticketType: ticketTypeMock,
    $executeRaw: $executeRawMock, $transaction: $transactionMock,
  },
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
    await expect(publishWalk('walk-1')).resolves.toEqual({ ok: false, error: 'Прогулка уже опубликована' })
  })
})

describe('deleteWalk', () => {
  it('throws when ticket count is greater than 0', async () => {
    walkMock.findFirst.mockResolvedValue({ id: 'walk-1', status: EventStatus.DRAFT })
    ticketMock.count.mockResolvedValue(1)
    await expect(deleteWalk('walk-1')).resolves.toEqual({ ok: false, error: expect.stringMatching(/проданными билетами/) })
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
    await expect(cancelWalk('walk-1')).resolves.toMatchObject({ ok: false })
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
    await expect(reactivateWalk('walk-1')).resolves.toEqual({ ok: false, error: 'Прогулка не отменена' })
  })

  it('throws when start time is in the past', async () => {
    walkMock.findFirst.mockResolvedValue({ id: 'walk-1', status: EventStatus.CANCELLED, startsAt: new Date(PAST) })
    await expect(reactivateWalk('walk-1')).resolves.toEqual({ ok: false, error: expect.stringMatching(/время прогулки уже прошло/) })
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
    await expect(updateWalkFull('walk-1', FULL_PAYLOAD)).resolves.toEqual({ ok: false, error: 'Недостаточно прав' })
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

// Total seats (sum of ticket type capacities) can never drop below tickets already sold.
describe('updateWalkFull — capacity vs sold tickets', () => {
  const withCapacities = (...capacities: number[]) => ({
    ...FULL_PAYLOAD,
    ticketTypes: capacities.map((capacity, i) => ({ name: `Тип ${i + 1}`, priceKopecks: 50000, capacity })),
  })

  beforeEach(() => {
    walkMock.update.mockResolvedValue({ id: 'walk-1' })
  })

  it('rejects a total below the sold tickets and writes nothing', async () => {
    ticketMock.count.mockResolvedValue(10)
    await expect(updateWalkFull('walk-1', withCapacities(5, 3)))
      .resolves.toEqual({ ok: false, error: 'Мест всего (8) меньше, чем уже продано билетов (10)' })
    expect(walkMock.update).not.toHaveBeenCalled()
    expect(ticketTypeMock.deleteMany).not.toHaveBeenCalled()
    expect(ticketTypeMock.createMany).not.toHaveBeenCalled()
  })

  it('accepts a total equal to the sold tickets', async () => {
    ticketMock.count.mockResolvedValue(8)
    await expect(updateWalkFull('walk-1', withCapacities(5, 3))).resolves.toEqual({ ok: true })
    expect(walkMock.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ capacity: 8 }) }))
  })

  it('counts sold tickets of this walk only', async () => {
    ticketMock.count.mockResolvedValue(0)
    await updateWalkFull('walk-1', withCapacities(5))
    expect(ticketMock.count).toHaveBeenCalledWith({ where: { walkId: 'walk-1' } })
  })

  it('locks the walk row before counting, so a concurrent checkout cannot slip in', async () => {
    ticketMock.count.mockResolvedValue(0)
    await updateWalkFull('walk-1', withCapacities(5))
    expect($executeRawMock).toHaveBeenCalledTimes(1)
    const [sqlParts, walkId] = $executeRawMock.mock.calls[0] as [TemplateStringsArray, string]
    expect(sqlParts.join('?')).toMatch(/SELECT id FROM "Walk" WHERE id = \? FOR UPDATE/)
    expect(walkId).toBe('walk-1')
    expect($executeRawMock.mock.invocationCallOrder[0]).toBeLessThan(ticketMock.count.mock.invocationCallOrder[0])
    expect(ticketMock.count.mock.invocationCallOrder[0]).toBeLessThan(walkMock.update.mock.invocationCallOrder[0])
  })
})

// The form sends Moscow wall-clock time; the server must not read it in its own time zone.
describe('walk dates are Moscow time, whatever the server time zone', () => {
  const originalTz = process.env.TZ
  beforeEach(() => {
    process.env.TZ = 'UTC'
    walkMock.update.mockResolvedValue({ id: 'walk-1' })
    walkMock.create.mockResolvedValue({ id: 'walk-2' })
    walkMock.findFirst.mockResolvedValue(null)
    ticketMock.count.mockResolvedValue(0)
  })
  afterEach(() => { process.env.TZ = originalTz })

  const MOSCOW_PAYLOAD = { ...FULL_PAYLOAD, startsAt: '2026-12-20T09:00', endsAt: '2026-12-20T11:30' }

  it('updateWalkFull stores 09:00 Moscow as 06:00 UTC', async () => {
    await updateWalkFull('walk-1', MOSCOW_PAYLOAD)
    const data = writtenData(walkMock.update)
    expect((data.startsAt as Date).toISOString()).toBe('2026-12-20T06:00:00.000Z')
    expect((data.endsAt as Date).toISOString()).toBe('2026-12-20T08:30:00.000Z')
  })

  it('createWalkFull stores 09:00 Moscow as 06:00 UTC', async () => {
    await createWalkFull(MOSCOW_PAYLOAD)
    const data = writtenData(walkMock.create)
    expect((data.startsAt as Date).toISOString()).toBe('2026-12-20T06:00:00.000Z')
    expect((data.endsAt as Date).toISOString()).toBe('2026-12-20T08:30:00.000Z')
  })
})

// Expected errors come back as values: Next.js hides thrown messages in production.
describe('walk actions return a result', () => {
  beforeEach(() => {
    walkMock.update.mockResolvedValue({ id: 'walk-1' })
    walkMock.create.mockResolvedValue({ id: 'walk-2' })
    ticketMock.count.mockResolvedValue(0)
  })

  it('createWalkFull returns the new id', async () => {
    walkMock.findFirst.mockResolvedValue(null)
    await expect(createWalkFull(FULL_PAYLOAD)).resolves.toEqual({ ok: true, id: 'walk-2' })
  })

  it('copyWalk returns the new id', async () => {
    walkMock.findFirst
      .mockResolvedValueOnce({
        id: 'walk-1', title: 'Утки', subtitle: null, description: 'd', startsAt: new Date(FUTURE), endsAt: null,
        location: 'Парк', coverPhotoUrl: 'https://x/y.jpg', priceKopecks: 0, capacity: 0, guideId: 1,
        reminderDaysBefore: null, ticketDateTime: null, meetingPoint: null, directions: null, accompaniment: null,
        importantInfo: null, ticketTypes: [],
      })
      .mockResolvedValue(null)
    await expect(copyWalk('walk-1')).resolves.toEqual({ ok: true, id: 'walk-2' })
  })

  it('a missing walk is a failed result, not a throw', async () => {
    walkMock.findFirst.mockResolvedValue(null)
    await expect(publishWalk('walk-x')).resolves.toEqual({ ok: false, error: 'Прогулка не найдена' })
  })

  it('a non-admin gets a failed result from every mutating action', async () => {
    authMock.mockResolvedValue({ user: { id: 'u', role: 'USER' } })
    const denied = { ok: false, error: 'Недостаточно прав' }
    await expect(createWalkFull(FULL_PAYLOAD)).resolves.toEqual(denied)
    await expect(publishWalk('walk-1')).resolves.toEqual(denied)
    await expect(cancelWalk('walk-1')).resolves.toEqual(denied)
    await expect(reactivateWalk('walk-1')).resolves.toEqual(denied)
    await expect(deleteWalk('walk-1')).resolves.toEqual(denied)
    await expect(copyWalk('walk-1')).resolves.toEqual(denied)
  })

  it('an unexpected database error still rejects', async () => {
    walkMock.update.mockRejectedValue(new Error('connection lost'))
    await expect(updateWalkFull('walk-1', FULL_PAYLOAD)).rejects.toThrow('connection lost')
  })
})

describe('copyWalk — photo credit', () => {
  const sourceWalk = (coverPhotoCredit: string | null) => ({
    id: 'walk-1', title: 'Утки', subtitle: null, description: 'd', startsAt: new Date(FUTURE), endsAt: null,
    location: 'Парк', coverPhotoUrl: 'https://x/y.jpg', coverPhotoCredit, coverPhotoAlt: null,
    priceKopecks: 0, capacity: 0, guideId: 1, reminderDaysBefore: null, ticketDateTime: null,
    meetingPoint: null, directions: null, accompaniment: null, importantInfo: null, ticketTypes: [],
  })

  beforeEach(() => {
    walkMock.create.mockResolvedValue({ id: 'walk-2' })
  })

  it('copies «Подпись к фото» to the new walk', async () => {
    walkMock.findFirst.mockResolvedValueOnce(sourceWalk('Фото: Иван Иванов')).mockResolvedValue(null)
    await copyWalk('walk-1')
    expect(writtenData(walkMock.create).coverPhotoCredit).toBe('Фото: Иван Иванов')
  })

  it('keeps an empty credit empty', async () => {
    walkMock.findFirst.mockResolvedValueOnce(sourceWalk(null)).mockResolvedValue(null)
    await copyWalk('walk-1')
    expect(writtenData(walkMock.create).coverPhotoCredit).toBeNull()
  })
})

describe('walk drafts without a guide', () => {
  beforeEach(() => {
    walkMock.update.mockResolvedValue({ id: 'walk-1' })
    walkMock.create.mockResolvedValue({ id: 'walk-2' })
    ticketTypeMock.deleteMany.mockResolvedValue({})
    ticketTypeMock.createMany.mockResolvedValue({})
  })

  it('createWalkFull creates a draft with guideId null', async () => {
    const result = await createWalkFull({ ...FULL_PAYLOAD, guideId: null })
    expect(result).toEqual({ ok: true, id: 'walk-2' })
    expect(writtenData(walkMock.create).guideId).toBeNull()
  })

  it('updateWalkFull on a draft disconnects the guide when guideId is null', async () => {
    walkMock.findFirst.mockResolvedValue({ status: EventStatus.DRAFT })
    ticketMock.count.mockResolvedValue(0)
    await expect(updateWalkFull('walk-1', { ...FULL_PAYLOAD, guideId: null })).resolves.toEqual({ ok: true })
    expect(writtenData(walkMock.update).guide).toEqual({ disconnect: true })
  })

  it('updateWalkFull refuses to remove the guide from an active walk', async () => {
    walkMock.findFirst.mockResolvedValue({ status: EventStatus.ACTIVE })
    ticketMock.count.mockResolvedValue(0)
    await expect(updateWalkFull('walk-1', { ...FULL_PAYLOAD, guideId: null }))
      .resolves.toEqual({ ok: false, error: 'У опубликованной прогулки должен быть гид' })
    expect(walkMock.update).not.toHaveBeenCalled()
  })

  it('publishWalk refuses a draft without a guide', async () => {
    walkMock.findFirst.mockResolvedValue({ id: 'walk-1', status: EventStatus.DRAFT, guideId: null, publishedBy: null, publishedAt: null })
    await expect(publishWalk('walk-1')).resolves.toEqual({ ok: false, error: 'Нельзя опубликовать: не выбран гид' })
    expect(walkMock.update).not.toHaveBeenCalled()
  })

  it('publishWalk still publishes a draft that has a guide', async () => {
    walkMock.findFirst.mockResolvedValue({ id: 'walk-1', status: EventStatus.DRAFT, guideId: 1, publishedBy: 'u1', publishedAt: null })
    await expect(publishWalk('walk-1')).resolves.toEqual({ ok: true })
    expect(walkMock.update).toHaveBeenCalled()
  })
})

describe('walk ticket values — no zeros', () => {
  beforeEach(() => {
    walkMock.update.mockResolvedValue({ id: 'walk-1' })
    walkMock.create.mockResolvedValue({ id: 'walk-2' })
    walkMock.findFirst.mockResolvedValue(null) // slug lookup: no clash
    ticketMock.count.mockResolvedValue(0)
  })

  const withPrice = (priceKopecks: number | null) => ({
    ...FULL_PAYLOAD,
    ticketTypes: [{ name: 'Взрослый', priceKopecks, capacity: 10 }],
  })

  it('createWalkFull refuses a ticket priced at 0', async () => {
    await expect(createWalkFull(withPrice(0))).resolves.toEqual({ ok: false, error: 'Цена билета должна быть больше 0' })
    expect(walkMock.create).not.toHaveBeenCalled()
  })

  it('createWalkFull still accepts a ticket with no price yet', async () => {
    await expect(createWalkFull(withPrice(null))).resolves.toEqual({ ok: true, id: 'walk-2' })
  })

  it('updateWalkFull refuses a ticket priced at 0', async () => {
    await expect(updateWalkFull('walk-1', withPrice(0))).resolves.toEqual({ ok: false, error: 'Цена билета должна быть больше 0' })
    expect(walkMock.update).not.toHaveBeenCalled()
  })

  it('publishWalk refuses a ticket type with 0 seats', async () => {
    walkMock.findFirst.mockResolvedValue({
      id: 'walk-1', status: EventStatus.DRAFT, guideId: 1, publishedBy: 'u1', publishedAt: null,
      ticketTypes: [{ capacity: 10 }, { capacity: 0 }],
    })
    await expect(publishWalk('walk-1')).resolves.toEqual({
      ok: false, error: 'Нельзя опубликовать: количество билетов каждого типа должно быть больше 0',
    })
    expect(walkMock.update).not.toHaveBeenCalled()
  })
})
