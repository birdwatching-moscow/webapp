import { describe, it, expect, vi, beforeEach } from 'vitest'

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    loginCode: { deleteMany: vi.fn() },
    passwordResetToken: { deleteMany: vi.fn() },
    adminLoginChallenge: { deleteMany: vi.fn() },
  },
}))

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))

import { cleanupExpiredTokens } from '@/lib/jobs/cleanupExpiredTokens'
import { TOKEN_CLEANUP_RETENTION_MS } from '@/lib/constants'

const NOW = new Date('2026-12-12T03:00:00.000Z')
const DAY_MS = 24 * 60 * 60 * 1000
const CUTOFF = new Date(NOW.getTime() - DAY_MS)
const STALE_WHERE = { OR: [{ expiresAt: { lt: CUTOFF } }, { usedAt: { lt: CUTOFF } }] }

beforeEach(() => {
  vi.clearAllMocks()
  prismaMock.loginCode.deleteMany.mockResolvedValue({ count: 5 })
  prismaMock.passwordResetToken.deleteMany.mockResolvedValue({ count: 2 })
  prismaMock.adminLoginChallenge.deleteMany.mockResolvedValue({ count: 1 })
})

describe('cleanupExpiredTokens', () => {
  it('keeps rows for 24 hours after they expire or are used', () => {
    expect(TOKEN_CLEANUP_RETENTION_MS).toBe(DAY_MS)
  })

  it.each([
    ['loginCode'],
    ['passwordResetToken'],
    ['adminLoginChallenge'],
  ] as const)('deletes %s rows expired or used more than 24 h ago', async (model) => {
    await cleanupExpiredTokens(NOW)
    expect(prismaMock[model].deleteMany).toHaveBeenCalledTimes(1)
    expect(prismaMock[model].deleteMany).toHaveBeenCalledWith({ where: STALE_WHERE })
  })

  it('returns the number of deleted rows per table', async () => {
    await expect(cleanupExpiredTokens(NOW)).resolves.toEqual({
      loginCodes: 5,
      passwordResetTokens: 2,
      adminLoginChallenges: 1,
    })
  })

  it('returns zeros when there is nothing to delete', async () => {
    prismaMock.loginCode.deleteMany.mockResolvedValue({ count: 0 })
    prismaMock.passwordResetToken.deleteMany.mockResolvedValue({ count: 0 })
    prismaMock.adminLoginChallenge.deleteMany.mockResolvedValue({ count: 0 })
    await expect(cleanupExpiredTokens(NOW)).resolves.toEqual({
      loginCodes: 0,
      passwordResetTokens: 0,
      adminLoginChallenges: 0,
    })
  })

  it('rejects when the database fails, so the route can report it', async () => {
    prismaMock.passwordResetToken.deleteMany.mockRejectedValue(new Error('db down'))
    await expect(cleanupExpiredTokens(NOW)).rejects.toThrow('db down')
  })
})
