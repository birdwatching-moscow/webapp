import { describe, it, expect, vi, beforeEach } from 'vitest'

// saveBirdId refuses a ticket type priced at 0 before touching the database.

const { authMock, birdIdMock, birdIdTicketTypeMock } = vi.hoisted(() => ({
  authMock: vi.fn(),
  birdIdMock: { upsert: vi.fn() },
  birdIdTicketTypeMock: { deleteMany: vi.fn() },
}))

vi.mock('@/lib/auth', () => ({ auth: authMock }))
vi.mock('@/lib/prisma', () => ({ prisma: { birdId: birdIdMock, birdIdTicketType: birdIdTicketTypeMock } }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }))

import { saveBirdId, type BirdIdInput } from '@/app/admin/birdid/_actions'

const input = (priceKopecks: number | null): BirdIdInput => ({
  title: 'Bird ID',
  formUrl: 'https://forms.example.com/birdid',
  startsAt: '2030-03-01',
  endsAt: '2030-05-01',
  durationHours: 40,
  difficulty: 2,
  schedule: 'По субботам',
  seminars: 'Лекции',
  includedInPrice: [],
  notIncluded: [],
  registrationDeadline: '2030-02-20',
  registrationOpen: true,
  teamMemberIds: [1],
  ticketTypes: [{ name: 'Стандартный', priceKopecks, capacity: 0 }],
})

beforeEach(() => {
  vi.clearAllMocks()
  authMock.mockResolvedValue({ user: { id: 'u1', role: 'ADMIN', email: 'admin@example.test' } })
  birdIdMock.upsert.mockResolvedValue({})
  birdIdTicketTypeMock.deleteMany.mockResolvedValue({})
})

describe('saveBirdId — ticket price', () => {
  it('refuses a ticket priced at 0 and writes nothing', async () => {
    await expect(saveBirdId(input(0))).rejects.toThrow('Цена билета должна быть больше 0')
    expect(birdIdTicketTypeMock.deleteMany).not.toHaveBeenCalled()
    expect(birdIdMock.upsert).not.toHaveBeenCalled()
  })

  it('saves a positive price', async () => {
    await saveBirdId(input(1_500_000))
    expect(birdIdMock.upsert).toHaveBeenCalled()
  })
})
