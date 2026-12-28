import { describe, it, expect, vi, beforeEach } from 'vitest'

// seo-part-9, SC9a: walk actions no longer take a location; new walks store '' and
// updates leave the stored value alone.

const { authMock, walkMock, ticketMock, ticketTypeMock, $executeRawMock, $transactionMock } = vi.hoisted(() => {
  const walkMock = { findFirst: vi.fn(), create: vi.fn(), update: vi.fn() }
  const ticketMock = { count: vi.fn() }
  const ticketTypeMock = { deleteMany: vi.fn().mockResolvedValue({}), createMany: vi.fn().mockResolvedValue({}) }
  const $executeRawMock = vi.fn().mockResolvedValue(1)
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
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { updateWalkFull, createWalkFull } from '@/app/admin/walks/_actions'

const FUTURE = '2030-06-01T09:00'

const PAYLOAD = {
  title: 'Утки на пруду',
  subtitle: 'Осенний маршрут',
  description: 'Описание',
  startsAt: FUTURE,
  endsAt: FUTURE,
  coverPhotoUrl: 'https://example.com/cover.jpg',
  guideId: 1,
  ticketTypes: [{ name: 'Стандартный', priceKopecks: 50000, capacity: 10 }],
}

const writtenData = (mock: ReturnType<typeof vi.fn>) =>
  (mock.mock.calls[0][0] as { data: Record<string, unknown> }).data

beforeEach(() => {
  vi.clearAllMocks()
  authMock.mockResolvedValue({ user: { id: 'u1', email: 'admin@example.com', role: 'ADMIN' } })
  walkMock.findFirst.mockResolvedValue(null)
  walkMock.create.mockResolvedValue({ id: 'walk-2' })
  walkMock.update.mockResolvedValue({ id: 'walk-1' })
})

describe('walk actions without «Локация»', () => {
  it('createWalkFull stores an empty location', async () => {
    await createWalkFull(PAYLOAD)
    expect(writtenData(walkMock.create).location).toBe('')
  })

  it('updateWalkFull does not write location, so the stored value stays', async () => {
    await updateWalkFull('walk-1', PAYLOAD)
    expect(writtenData(walkMock.update)).not.toHaveProperty('location')
  })
})
