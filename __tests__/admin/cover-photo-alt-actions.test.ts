import { describe, it, expect, vi, beforeEach } from 'vitest'

// Walk and expedition actions store «Что на фото» trimmed, '' as null, reject anything
// over 300 characters before writing, and carry it over when an event is copied.

const mocks = vi.hoisted(() => {
  const walk = { findFirst: vi.fn(), create: vi.fn(), update: vi.fn() }
  const ticket = { count: vi.fn() }
  const ticketType = { deleteMany: vi.fn(), createMany: vi.fn() }
  const expedition = { findFirst: vi.fn(), create: vi.fn(), update: vi.fn() }
  const expeditionDay = { deleteMany: vi.fn() }
  const expeditionTicketType = { deleteMany: vi.fn() }
  const $executeRaw = vi.fn()
  const tx = { walk, ticket, ticketType, expedition, expeditionDay, expeditionTicketType, $executeRaw }
  const $transaction = vi.fn((arg: unknown) =>
    typeof arg === 'function' ? (arg as (t: typeof tx) => Promise<unknown>)(tx) : Promise.all(arg as unknown[]),
  )
  return { auth: vi.fn(), prisma: { ...tx, $transaction } }
})

vi.mock('@/lib/auth', () => ({ auth: mocks.auth }))
vi.mock('@/lib/prisma', () => ({ prisma: mocks.prisma }))

import { createWalkFull, updateWalkFull, copyWalk } from '@/app/admin/walks/_actions'
import { createExpedition, updateExpedition, copyExpedition } from '@/app/admin/expeditions/_actions'

const { prisma } = mocks
const FUTURE = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
const ALT = 'Кряква плывёт по пруду'
const TOO_LONG = 'а'.repeat(301)
const LONGEST = 'а'.repeat(300)

const WALK_INPUT = {
  title: 'Утки на пруду',
  description: 'Описание',
  startsAt: '2099-06-01T09:00',
  location: 'Парк',
  coverPhotoUrl: 'https://example.com/cover.jpg',
  guideId: 1,
  ticketTypes: [{ name: 'Стандартный', priceKopecks: 50000, capacity: 10 }],
}

const EXPEDITION_INPUT = {
  type: 'EXPEDITION' as const,
  title: 'Байкал',
  description: 'Неделя на Байкале',
  startsAt: FUTURE.toISOString(),
  coverPhotoUrl: 'https://example.com/baikal.jpg',
  galleryItems: [],
  checklistItems: [],
  totalSpots: 10,
  spotsLeft: 10,
  guideIds: ['1'],
  days: [],
}

const written = (mock: ReturnType<typeof vi.fn>) =>
  (mock.mock.calls[0][0] as { data: Record<string, unknown> }).data

beforeEach(() => {
  vi.clearAllMocks()
  mocks.auth.mockResolvedValue({ user: { id: 'u1', role: 'ADMIN', email: 'admin@example.com' } })
  prisma.walk.findFirst.mockResolvedValue(null)
  prisma.walk.create.mockResolvedValue({ id: 'walk-2' })
  prisma.walk.update.mockResolvedValue({ id: 'walk-1' })
  prisma.ticket.count.mockResolvedValue(0)
  prisma.ticketType.deleteMany.mockResolvedValue({})
  prisma.ticketType.createMany.mockResolvedValue({})
  prisma.$executeRaw.mockResolvedValue(1)
  prisma.expedition.findFirst.mockResolvedValue(null)
  prisma.expedition.create.mockResolvedValue({ id: 'exp-2' })
  prisma.expedition.update.mockResolvedValue({ id: 'exp-1' })
  prisma.expeditionDay.deleteMany.mockResolvedValue({})
  prisma.expeditionTicketType.deleteMany.mockResolvedValue({})
})

const WRITES = [
  ['createWalkFull', (alt?: string | null) => createWalkFull({ ...WALK_INPUT, coverPhotoAlt: alt }), () => prisma.walk.create],
  ['updateWalkFull', (alt?: string | null) => updateWalkFull('walk-1', { ...WALK_INPUT, coverPhotoAlt: alt }), () => prisma.walk.update],
  ['createExpedition', (alt?: string | null) => createExpedition({ ...EXPEDITION_INPUT, coverPhotoAlt: alt }), () => prisma.expedition.create],
  ['updateExpedition', (alt?: string | null) => updateExpedition('exp-1', { ...EXPEDITION_INPUT, coverPhotoAlt: alt }), () => prisma.expedition.update],
] as const

describe.each(WRITES)('%s — coverPhotoAlt', (_name, run, writeMock) => {
  it('stores the trimmed value', async () => {
    await expect(run(`  ${ALT} `)).resolves.toMatchObject({ ok: true })
    expect(written(writeMock()).coverPhotoAlt).toBe(ALT)
  })

  it('stores exactly 300 characters', async () => {
    await expect(run(LONGEST)).resolves.toMatchObject({ ok: true })
    expect(written(writeMock()).coverPhotoAlt).toBe(LONGEST)
  })

  it.each([[''], ['   '], [null], [undefined]])('stores %j as null', async (alt) => {
    await expect(run(alt)).resolves.toMatchObject({ ok: true })
    expect(written(writeMock()).coverPhotoAlt).toBeNull()
  })

  it('rejects more than 300 characters without writing', async () => {
    await expect(run(TOO_LONG)).resolves.toEqual({ ok: false, error: 'Что на фото: не более 300 символов.' })
    expect(writeMock()).not.toHaveBeenCalled()
  })
})

describe('copying keeps «Что на фото»', () => {
  it('copyWalk', async () => {
    prisma.walk.findFirst
      .mockResolvedValueOnce({
        id: 'walk-1', title: 'Утки', subtitle: null, description: 'd', startsAt: FUTURE, endsAt: null,
        location: 'Парк', coverPhotoUrl: 'https://x/y.jpg', coverPhotoCredit: null, coverPhotoAlt: ALT,
        priceKopecks: 0, capacity: 0, guideId: 1, reminderDaysBefore: null, ticketDateTime: null,
        meetingPoint: null, directions: null, accompaniment: null, importantInfo: null, ticketTypes: [],
      })
      .mockResolvedValue(null)
    await copyWalk('walk-1')
    expect(written(prisma.walk.create).coverPhotoAlt).toBe(ALT)
  })

  it('copyExpedition', async () => {
    prisma.expedition.findFirst
      .mockResolvedValueOnce({
        id: 'exp-1', title: 'Байкал', description: 'd', startsAt: FUTURE, endsAt: null,
        coverPhotoUrl: 'https://x/y.jpg', coverPhotoCredit: null, coverPhotoAlt: ALT,
        galleryItems: [], checklistItems: [], durationDays: null, aboutTitle: null, aboutText: null,
        difficulty: null, includedItems: [], excludedItems: [], totalSpots: 10,
        guides: [], days: [], ticketTypes: [],
      })
      .mockResolvedValue(null)
    await copyExpedition('exp-1')
    expect(written(prisma.expedition.create).coverPhotoAlt).toBe(ALT)
  })
})
