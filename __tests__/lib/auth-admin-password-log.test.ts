import { describe, it, expect, vi, beforeEach } from 'vitest'

const { prismaMock, bcryptCompareMock, log } = vi.hoisted(() => ({
  prismaMock: {
    user: { findFirst: vi.fn() },
    adminLoginChallenge: { findFirst: vi.fn(), update: vi.fn() },
  },
  bcryptCompareMock: vi.fn(),
  log: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))
vi.mock('bcryptjs', () => ({ default: { compare: bcryptCompareMock, hash: vi.fn() } }))
vi.mock('@/lib/auth/challenge', () => ({ hashChallengeToken: (t: string) => `hash:${t}` }))
vi.mock('@/lib/appLogger', () => ({ createAppLogger: () => log }))

import { authorizeAdminTwoFactor, authorizeCredentials } from '@/lib/auth/authorize'

const ADMIN = {
  id: 'admin-1',
  email: 'admin@example.com',
  name: 'Анна',
  role: 'ADMIN' as const,
  deletedAt: null,
  blockedAt: null,
  passwordHash: '$2b$12$somehash',
  passwordResetRequired: false,
  sessionVersion: 0,
}

beforeEach(() => {
  vi.clearAllMocks()
  prismaMock.user.findFirst.mockResolvedValue(ADMIN)
  prismaMock.adminLoginChallenge.findFirst.mockResolvedValue({ id: 'ch-1', usedAt: null })
  prismaMock.adminLoginChallenge.update.mockResolvedValue({})
})

const twoFactor = () => authorizeAdminTwoFactor({ email: ADMIN.email, challengeToken: 'tok', password: 'guess-123' })
const credentials = () => authorizeCredentials({ email: ADMIN.email, password: 'guess-123' })

describe('failed admin password attempts are logged', () => {
  it.each([
    ['2fa', twoFactor],
    ['password', credentials],
  ] as const)('%s flow: wrong password → one warning with userId and role', async (flow, run) => {
    bcryptCompareMock.mockResolvedValue(false)
    await expect(run()).resolves.toBeNull()
    expect(log.warn).toHaveBeenCalledTimes(1)
    const [msg, ctx] = log.warn.mock.calls[0] as [string, Record<string, unknown>]
    expect(msg).toBe('admin sign-in: wrong password')
    expect(ctx).toEqual({ userId: 'admin-1', role: 'ADMIN', flow })
  })

  it('never logs the password or the email', async () => {
    bcryptCompareMock.mockResolvedValue(false)
    await twoFactor()
    const logged = JSON.stringify(log.warn.mock.calls)
    expect(logged).not.toContain('guess-123')
    expect(logged).not.toContain('admin@example.com')
  })

  it('correct password logs nothing', async () => {
    bcryptCompareMock.mockResolvedValue(true)
    await twoFactor()
    await credentials()
    expect(log.warn).not.toHaveBeenCalled()
  })
})
