import { describe, it, expect, vi, beforeEach } from 'vitest'

const { authMock, prismaMock } = vi.hoisted(() => ({
  authMock: vi.fn(),
  prismaMock: { request: { findUnique: vi.fn(), update: vi.fn(), delete: vi.fn() } },
}))

vi.mock('@/lib/auth', () => ({ auth: authMock }))
vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { getRequestMessage } from '@/app/admin/requests/_actions'

const FULL_MESSAGE = 'Здравствуйте! Хотим заказать частную экскурсию для группы из 12 человек. '.repeat(40)

beforeEach(() => {
  vi.clearAllMocks()
  authMock.mockResolvedValue({ user: { id: 'admin-1', role: 'ADMIN' } })
  prismaMock.request.findUnique.mockResolvedValue({ message: FULL_MESSAGE })
})

describe('getRequestMessage (C19)', () => {
  it.each(['ADMIN', 'SUPERADMIN'])('returns the full message to a %s, selecting only the message', async (role) => {
    authMock.mockResolvedValue({ user: { id: 'admin-1', role } })
    await expect(getRequestMessage('req-1')).resolves.toBe(FULL_MESSAGE)
    expect(prismaMock.request.findUnique).toHaveBeenCalledWith({ where: { id: 'req-1' }, select: { message: true } })
  })

  it('rejects for an unknown id', async () => {
    prismaMock.request.findUnique.mockResolvedValue(null)
    await expect(getRequestMessage('missing')).rejects.toThrow()
  })

  it('rejects without a session and never queries', async () => {
    authMock.mockResolvedValue(null)
    await expect(getRequestMessage('req-1')).rejects.toThrow('Forbidden')
    expect(prismaMock.request.findUnique).not.toHaveBeenCalled()
  })

  it('rejects for a non-admin and never queries', async () => {
    authMock.mockResolvedValue({ user: { id: 'u1', role: 'USER' } })
    await expect(getRequestMessage('req-1')).rejects.toThrow('Forbidden')
    expect(prismaMock.request.findUnique).not.toHaveBeenCalled()
  })
})
