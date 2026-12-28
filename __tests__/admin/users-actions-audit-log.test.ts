import { describe, it, expect, vi, beforeEach } from 'vitest'

const { authMock, prismaMock, tx, log } = vi.hoisted(() => {
  const tx = {
    user: { update: vi.fn(), count: vi.fn() },
    roleChangeLog: { create: vi.fn() },
  }
  return {
    tx,
    authMock: vi.fn(),
    log: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
    prismaMock: {
      $transaction: vi.fn(async (cb: (t: typeof tx) => unknown) => cb(tx)),
      user: { findFirst: vi.fn(), update: vi.fn(), count: vi.fn() },
    },
  }
})

vi.mock('@/lib/auth', () => ({ auth: authMock }))
vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/appLogger', () => ({ createAppLogger: () => log }))

import { changeUserRole, blockUser, unblockUser, deleteUser } from '@/app/admin/users/_actions'

const SUPERADMIN_SESSION = { user: { id: 'su-1', role: 'SUPERADMIN' as const, name: 'SA', email: 'sa@example.com' } }

beforeEach(() => {
  vi.clearAllMocks()
  authMock.mockResolvedValue(SUPERADMIN_SESSION)
  prismaMock.user.findFirst.mockResolvedValue({ id: 'target-1', role: 'USER', deletedAt: null, blockedAt: null })
  prismaMock.user.count.mockResolvedValue(2)
  prismaMock.user.update.mockResolvedValue({})
  tx.user.update.mockResolvedValue({})
  tx.roleChangeLog.create.mockResolvedValue({})
})

/** The single audit record: a warning (shipped to BetterStack, no alert email) with actor and target ids. */
function auditRecord(): [string, Record<string, unknown>] {
  expect(log.warn).toHaveBeenCalledTimes(1)
  expect(log.error).not.toHaveBeenCalled()
  return log.warn.mock.calls[0] as [string, Record<string, unknown>]
}

describe('admin actions are written to the logs', () => {
  it('role change → "admin action: role changed" with actor, target, from and to', async () => {
    await changeUserRole('target-1', 'ADMIN')
    const [msg, ctx] = auditRecord()
    expect(msg).toBe('admin action: role changed')
    expect(ctx).toEqual({ actorId: 'su-1', targetUserId: 'target-1', fromRole: 'USER', toRole: 'ADMIN' })
  })

  it('block → "admin action: user blocked"', async () => {
    await blockUser('target-1')
    const [msg, ctx] = auditRecord()
    expect(msg).toBe('admin action: user blocked')
    expect(ctx).toEqual({ actorId: 'su-1', targetUserId: 'target-1', targetRole: 'USER' })
  })

  it('unblock → "admin action: user unblocked"', async () => {
    await unblockUser('target-1')
    const [msg, ctx] = auditRecord()
    expect(msg).toBe('admin action: user unblocked')
    expect(ctx).toEqual({ actorId: 'su-1', targetUserId: 'target-1', targetRole: 'USER' })
  })

  it('delete → "admin action: user deleted"', async () => {
    await deleteUser('target-1')
    const [msg, ctx] = auditRecord()
    expect(msg).toBe('admin action: user deleted')
    expect(ctx).toEqual({ actorId: 'su-1', targetUserId: 'target-1', targetRole: 'USER' })
  })

  it('never logs email addresses', async () => {
    prismaMock.user.findFirst.mockResolvedValue({ id: 'target-1', role: 'USER', email: 'victim@example.com', deletedAt: null, blockedAt: null })
    await changeUserRole('target-1', 'ADMIN')
    expect(JSON.stringify(log.warn.mock.calls)).not.toMatch(/@example\.com/)
  })
})

describe('nothing is logged when the action is refused or fails', () => {
  it('refused action (changing own role) logs nothing', async () => {
    await expect(changeUserRole('su-1', 'USER')).rejects.toThrow()
    expect(log.warn).not.toHaveBeenCalled()
  })

  it('failed DB write logs nothing', async () => {
    prismaMock.user.update.mockRejectedValue(new Error('db down'))
    await expect(blockUser('target-1')).rejects.toThrow('db down')
    expect(log.warn).not.toHaveBeenCalled()
  })
})
