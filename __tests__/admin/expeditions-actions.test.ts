import { describe, it, expect, vi, beforeEach } from 'vitest'

const { authMock, expeditionMock, expeditionDayMock, expeditionTicketTypeMock, requestMock, userMock } = vi.hoisted(() => ({
  authMock: vi.fn(),
  expeditionMock: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
  expeditionDayMock: { deleteMany: vi.fn(), createMany: vi.fn() },
  expeditionTicketTypeMock: { deleteMany: vi.fn() },
  requestMock: { count: vi.fn() },
  // publishExpedition checks the publishing admin still exists before recording publishedBy
  userMock: { count: vi.fn().mockResolvedValue(1) },
}))

vi.mock('@/lib/auth', () => ({ auth: authMock }))
vi.mock('@/lib/prisma', () => {
  const prisma = {
    expedition: expeditionMock,
    expeditionDay: expeditionDayMock,
    expeditionTicketType: expeditionTicketTypeMock,
    request: requestMock,
    user: userMock,
  }
  // The interactive transaction gets the same mocks as its tx client.
  return { prisma: { ...prisma, $transaction: (fn: (tx: typeof prisma) => Promise<unknown>) => fn(prisma) } }
})

import {
  createExpedition,
  updateExpedition,
  publishExpedition,
  cancelExpedition,
  deleteExpedition,
  reactivateExpedition,
} from '@/app/admin/expeditions/_actions'
import { EventStatus } from '@/generated/prisma/client'

const ADMIN_SESSION = { user: { id: 'u1', role: 'ADMIN' as const, name: 'Admin' } }
const FUTURE = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()

const VALID_EXPEDITION_INPUT = {
  type: 'EXPEDITION' as const,
  title: 'Test Expedition',
  description: 'Description',
  startsAt: FUTURE,
  coverPhotoUrl: 'https://example.com/photo.jpg',
  galleryItems: [
    { url: 'https://example.com/g1.jpg', species: 'Bird 1', author: 'Author 1' },
    { url: 'https://example.com/g2.jpg', species: 'Bird 2', author: 'Author 2' },
  ],
  checklistItems: [],
  totalSpots: 10,
  spotsLeft: 10,
  guideIds: ['1', '2'],
  days: [{ clientId: 'day-1', dayNumber: 1, title: 'Day 1', description: 'Desc', photoUrl: '', photoCredit: '' }],
}

beforeEach(() => {
  vi.clearAllMocks()
  authMock.mockResolvedValue(ADMIN_SESSION)
  expeditionMock.create.mockResolvedValue({ id: 'exp-1' })
  expeditionMock.findFirst.mockResolvedValue(null)
})

describe('createExpedition — gallery items', () => {
  it('accepts galleryItems with 3 or fewer items', async () => {
    const input = {
      ...VALID_EXPEDITION_INPUT,
      galleryItems: Array.from({ length: 3 }, (_, i) => ({ url: `https://example.com/g${i}.jpg`, species: '', author: '' })),
    }
    await expect(createExpedition(input)).resolves.not.toThrow()
  })

  it('rejects galleryItems array longer than 3 items', async () => {
    const input = {
      ...VALID_EXPEDITION_INPUT,
      galleryItems: Array.from({ length: 4 }, (_, i) => ({ url: `https://example.com/g${i}.jpg`, species: '', author: '' })),
    }
    await expect(createExpedition(input)).resolves.toEqual({ ok: false, error: expect.stringMatching(/не более 3/) })
  })
})

describe('updateExpedition — gallery items', () => {
  it('rejects galleryItems array longer than 3 items', async () => {
    const input = {
      ...VALID_EXPEDITION_INPUT,
      galleryItems: Array.from({ length: 4 }, (_, i) => ({ url: `https://example.com/g${i}.jpg`, species: '', author: '' })),
    }
    await expect(updateExpedition('exp-1', input)).resolves.toEqual({ ok: false, error: expect.stringMatching(/не более 3/) })
  })
})

describe('updateExpedition — seats left vs total', () => {
  it('rejects spotsLeft > totalSpots before touching the DB', async () => {
    await expect(updateExpedition('exp-1', { ...VALID_EXPEDITION_INPUT, totalSpots: 11, spotsLeft: 12 }))
      .resolves.toEqual({ ok: false, error: 'Мест осталось: не может быть больше, чем мест всего (11)' })
    expect(expeditionDayMock.deleteMany).not.toHaveBeenCalled()
    expect(expeditionTicketTypeMock.deleteMany).not.toHaveBeenCalled()
    expect(expeditionMock.update).not.toHaveBeenCalled()
  })

  it('rejects a negative spotsLeft', async () => {
    await expect(updateExpedition('exp-1', { ...VALID_EXPEDITION_INPUT, totalSpots: 11, spotsLeft: -1 }))
      .resolves.toEqual({ ok: false, error: 'Мест осталось: не может быть меньше 0' })
    expect(expeditionMock.update).not.toHaveBeenCalled()
  })

  it('accepts spotsLeft equal to totalSpots', async () => {
    expeditionMock.update.mockResolvedValue({})
    await expect(updateExpedition('exp-1', { ...VALID_EXPEDITION_INPUT, totalSpots: 11, spotsLeft: 11 }))
      .resolves.toEqual({ ok: true })
    expect(expeditionMock.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ totalSpots: 11, spotsLeft: 11 }) }),
    )
  })
})

const ACTIVE_EXPEDITION = {
  id: 'exp-1',
  status: EventStatus.ACTIVE,
  startsAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
  publishedAt: null,
  publishedBy: null,
}

const DRAFT_EXPEDITION = { ...ACTIVE_EXPEDITION, status: EventStatus.DRAFT }
const CANCELLED_EXPEDITION = { ...ACTIVE_EXPEDITION, status: EventStatus.CANCELLED }
const PAST_EXPEDITION = { ...CANCELLED_EXPEDITION, startsAt: new Date(Date.now() - 60 * 60 * 1000) }

describe('publishExpedition', () => {
  it('throws when expedition is already ACTIVE', async () => {
    expeditionMock.findFirst.mockResolvedValue(ACTIVE_EXPEDITION)
    await expect(publishExpedition('exp-1')).resolves.toEqual({ ok: false, error: 'Экспедиция уже опубликована' })
  })

  it('calls expedition.update with ACTIVE when status is DRAFT', async () => {
    expeditionMock.findFirst.mockResolvedValue(DRAFT_EXPEDITION)
    expeditionMock.update.mockResolvedValue({})
    await publishExpedition('exp-1')
    expect(expeditionMock.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: EventStatus.ACTIVE }) })
    )
  })
})

describe('cancelExpedition', () => {
  it('throws when expedition is not ACTIVE', async () => {
    expeditionMock.findFirst.mockResolvedValue(DRAFT_EXPEDITION)
    await expect(cancelExpedition('exp-1')).resolves.toMatchObject({ ok: false })
  })

  it('calls expedition.update with CANCELLED when expedition is ACTIVE', async () => {
    expeditionMock.findFirst.mockResolvedValue(ACTIVE_EXPEDITION)
    expeditionMock.update.mockResolvedValue({})
    await cancelExpedition('exp-1')
    expect(expeditionMock.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: EventStatus.CANCELLED }) })
    )
  })
})

describe('reactivateExpedition', () => {
  it('throws when expedition is not CANCELLED', async () => {
    expeditionMock.findFirst.mockResolvedValue(DRAFT_EXPEDITION)
    await expect(reactivateExpedition('exp-1')).resolves.toEqual({ ok: false, error: 'Экспедиция не отменена' })
  })

  it('throws when start time is in the past', async () => {
    expeditionMock.findFirst.mockResolvedValue(PAST_EXPEDITION)
    await expect(reactivateExpedition('exp-1')).resolves.toEqual({ ok: false, error: expect.stringMatching(/время экспедиции уже прошло/) })
  })

  it('sets status to ACTIVE when CANCELLED and start time is in the future', async () => {
    expeditionMock.findFirst.mockResolvedValue(CANCELLED_EXPEDITION)
    expeditionMock.update.mockResolvedValue({})
    await reactivateExpedition('exp-1')
    expect(expeditionMock.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: EventStatus.ACTIVE }) })
    )
  })
})

describe('deleteExpedition', () => {
  it('throws when linked requests exist', async () => {
    requestMock.count.mockResolvedValue(1)
    await expect(deleteExpedition('exp-1')).resolves.toEqual({ ok: false, error: 'Нельзя удалить экспедицию с заявками.' })
  })

  it('calls expedition.update with DELETED when no requests exist', async () => {
    requestMock.count.mockResolvedValue(0)
    expeditionMock.update.mockResolvedValue({})
    await deleteExpedition('exp-1')
    expect(expeditionMock.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'DELETED' }) })
    )
  })
})

describe('expedition ticket values — no zeros', () => {
  const withPrice = (priceKopecks: number | null) => ({
    ...VALID_EXPEDITION_INPUT,
    ticketTypes: [{ name: 'Стандартный', priceKopecks, capacity: 10 }],
  })

  it('createExpedition refuses a ticket priced at 0', async () => {
    await expect(createExpedition(withPrice(0))).resolves.toEqual({ ok: false, error: 'Цена билета должна быть больше 0' })
    expect(expeditionMock.create).not.toHaveBeenCalled()
  })

  it('createExpedition still accepts a ticket with no price yet', async () => {
    await expect(createExpedition(withPrice(null))).resolves.toEqual({ ok: true, id: 'exp-1' })
  })

  it('updateExpedition refuses a ticket priced at 0', async () => {
    await expect(updateExpedition('exp-1', withPrice(0))).resolves.toEqual({ ok: false, error: 'Цена билета должна быть больше 0' })
    expect(expeditionMock.update).not.toHaveBeenCalled()
  })

  it('publishExpedition refuses a ticket type with 0 seats', async () => {
    expeditionMock.findFirst.mockResolvedValue({ ...DRAFT_EXPEDITION, ticketTypes: [{ capacity: 0 }] })
    await expect(publishExpedition('exp-1')).resolves.toEqual({
      ok: false, error: 'Нельзя опубликовать: количество билетов каждого типа должно быть больше 0',
    })
    expect(expeditionMock.update).not.toHaveBeenCalled()
  })
})
