import { describe, it, expect, vi, beforeEach } from 'vitest'

// Saving an expedition replaces its days and ticket types. The deletes and the update must
// run in one transaction, so a failed update can't leave the expedition without its programme.

const { authMock, root, tx, $transactionMock } = vi.hoisted(() => {
  const models = () => ({
    expedition: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
    expeditionDay: { deleteMany: vi.fn() },
    expeditionTicketType: { deleteMany: vi.fn(), createMany: vi.fn() },
    request: { count: vi.fn() },
    user: { count: vi.fn() },
  })
  const tx = models()
  return {
    authMock: vi.fn(),
    root: models(),
    tx,
    $transactionMock: vi.fn((fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
  }
})

vi.mock('@/lib/auth', () => ({ auth: authMock }))
vi.mock('@/lib/prisma', () => ({ prisma: { ...root, $transaction: $transactionMock } }))

import {
  updateExpedition,
  createExpedition,
  copyExpedition,
  publishExpedition,
  cancelExpedition,
  reactivateExpedition,
  deleteExpedition,
} from '@/app/admin/expeditions/_actions'

const INPUT = {
  type: 'EXPEDITION' as const,
  title: 'Байкал',
  description: 'Неделя на Байкале',
  startsAt: '2027-06-01',
  endsAt: '2027-06-02',
  coverPhotoUrl: 'https://example.com/baikal.jpg',
  galleryItems: [],
  checklistItems: [],
  totalSpots: 10,
  spotsLeft: 10,
  guideIds: ['1'],
  days: [{ clientId: 'd1', dayNumber: 1, title: 'День 1', description: 'Нерпа', photoUrl: '', photoCredit: '' }],
  ticketTypes: [{ name: 'Стандартный', priceKopecks: 100000, capacity: 10 }],
}

beforeEach(() => {
  vi.clearAllMocks()
  authMock.mockResolvedValue({ user: { id: 'u1', role: 'ADMIN', email: 'a@test.com' } })
  for (const m of [root, tx]) {
    m.expedition.update.mockResolvedValue({ id: 'exp-1' })
    m.expedition.create.mockResolvedValue({ id: 'exp-2' })
    m.expeditionDay.deleteMany.mockResolvedValue({ count: 1 })
    m.expeditionTicketType.deleteMany.mockResolvedValue({ count: 1 })
  }
})

describe('updateExpedition — one transaction', () => {
  it('deletes days and ticket types and updates inside the same transaction', async () => {
    await expect(updateExpedition('exp-1', INPUT)).resolves.toEqual({ ok: true })
    expect($transactionMock).toHaveBeenCalledTimes(1)
    expect(tx.expeditionDay.deleteMany).toHaveBeenCalledWith({ where: { expeditionId: 'exp-1' } })
    expect(tx.expeditionTicketType.deleteMany).toHaveBeenCalledWith({ where: { expeditionId: 'exp-1' } })
    expect(tx.expedition.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'exp-1' } }))
  })

  it('writes nothing outside the transaction', async () => {
    await updateExpedition('exp-1', INPUT)
    expect(root.expeditionDay.deleteMany).not.toHaveBeenCalled()
    expect(root.expeditionTicketType.deleteMany).not.toHaveBeenCalled()
    expect(root.expedition.update).not.toHaveBeenCalled()
  })

  it('a failed update rejects the transaction, so the deletes roll back', async () => {
    tx.expedition.update.mockRejectedValue(new Error('value too long for type character varying(150)'))
    await expect(updateExpedition('exp-1', INPUT)).rejects.toThrow(/value too long/)
    expect($transactionMock).toHaveBeenCalledTimes(1)
  })
})

describe('expedition actions return a result', () => {
  it('createExpedition returns the new id', async () => {
    root.expedition.findFirst.mockResolvedValue(null)
    await expect(createExpedition(INPUT)).resolves.toEqual({ ok: true, id: 'exp-2' })
  })

  it('copyExpedition returns the new id', async () => {
    root.expedition.findFirst
      .mockResolvedValueOnce({
        id: 'exp-1', title: 'Байкал', description: 'd', startsAt: new Date('2027-06-01'), endsAt: null,
        coverPhotoUrl: 'https://x/y.jpg', coverPhotoCredit: null, galleryItems: [], checklistItems: [],
        durationDays: null, aboutTitle: null, aboutText: null, difficulty: null, includedItems: [], excludedItems: [],
        totalSpots: 10, guides: [], days: [], ticketTypes: [],
      })
      .mockResolvedValue(null)
    await expect(copyExpedition('exp-1')).resolves.toEqual({ ok: true, id: 'exp-2' })
  })

  it('a missing expedition is a failed result, not a throw', async () => {
    root.expedition.findFirst.mockResolvedValue(null)
    await expect(publishExpedition('exp-x')).resolves.toEqual({ ok: false, error: 'Экспедиция не найдена' })
  })

  it('a non-admin gets a failed result from every action', async () => {
    authMock.mockResolvedValue({ user: { id: 'u', role: 'USER' } })
    const denied = { ok: false, error: 'Недостаточно прав' }
    await expect(updateExpedition('exp-1', INPUT)).resolves.toEqual(denied)
    await expect(createExpedition(INPUT)).resolves.toEqual(denied)
    await expect(publishExpedition('exp-1')).resolves.toEqual(denied)
    await expect(cancelExpedition('exp-1')).resolves.toEqual(denied)
    await expect(reactivateExpedition('exp-1')).resolves.toEqual(denied)
    await expect(deleteExpedition('exp-1')).resolves.toEqual(denied)
    await expect(copyExpedition('exp-1')).resolves.toEqual(denied)
    expect($transactionMock).not.toHaveBeenCalled()
  })
})
