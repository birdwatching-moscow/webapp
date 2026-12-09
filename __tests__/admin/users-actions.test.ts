import { describe, it, expect, vi, beforeEach } from 'vitest'

const txMock = {
  user: { update: vi.fn(), count: vi.fn() },
  roleChangeLog: { create: vi.fn() },
}

const { authMock, prismaMock } = vi.hoisted(() => {
  const txMock = {
    user: { update: vi.fn(), count: vi.fn() },
    roleChangeLog: { create: vi.fn() },
  }
  return {
    authMock: vi.fn(),
    prismaMock: {
      $transaction: vi.fn().mockImplementation(async (cb: (tx: typeof txMock) => unknown) => cb(txMock)),
      user: { findFirst: vi.fn(), update: vi.fn(), count: vi.fn() },
      _tx: txMock,
    },
  }
})

const { revalidatePathMock } = vi.hoisted(() => ({ revalidatePathMock: vi.fn() }))

vi.mock('@/lib/auth', () => ({ auth: authMock }))
vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))
vi.mock('next/cache', () => ({ revalidatePath: revalidatePathMock }))

import { changeUserRole, blockUser, unblockUser, deleteUser } from '@/app/admin/users/_actions'

const SUPERADMIN_SESSION = { user: { id: 'su-1', role: 'SUPERADMIN' as const, name: 'SA' } }
const ADMIN_SESSION = { user: { id: 'a-1', role: 'ADMIN' as const, name: 'A' } }

// Access the tx mock via the hoisted prismaMock
const tx = prismaMock._tx

beforeEach(() => {
  vi.clearAllMocks()
  authMock.mockResolvedValue(SUPERADMIN_SESSION)
  prismaMock.user.findFirst.mockResolvedValue({ id: 'target-1', role: 'USER', deletedAt: null, blockedAt: null })
  prismaMock.user.count.mockResolvedValue(2)
  prismaMock.$transaction.mockImplementation(async (cb: (t: typeof tx) => unknown) => cb(tx))
  tx.user.count.mockResolvedValue(2)
  tx.user.update.mockResolvedValue({})
  tx.roleChangeLog.create.mockResolvedValue({})
})

describe('changeUserRole — permissions', () => {
  it('throws "Недостаточно прав" when called as ADMIN', async () => {
    authMock.mockResolvedValue(ADMIN_SESSION)
    await expect(changeUserRole('target-1', 'ADMIN')).rejects.toThrow('Недостаточно прав')
  })
})

describe('changeUserRole — guards', () => {
  it('throws when targetUserId equals current user id (self-change)', async () => {
    await expect(changeUserRole('su-1', 'ADMIN')).rejects.toThrow()
  })

  it('throws when demoting the last SUPERADMIN', async () => {
    prismaMock.user.findFirst.mockResolvedValue({ id: 'target-1', role: 'SUPERADMIN', deletedAt: null })
    prismaMock.user.count.mockResolvedValue(1)
    await expect(changeUserRole('target-1', 'ADMIN')).rejects.toThrow()
  })
})

describe('changeUserRole — happy path', () => {
  it('executes a prisma.$transaction for a valid role change', async () => {
    await changeUserRole('target-1', 'ADMIN')
    expect(prismaMock.$transaction).toHaveBeenCalled()
  })

  it('writes both User.role update and RoleChangeLog inside the transaction', async () => {
    await changeUserRole('target-1', 'ADMIN')
    expect(tx.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ role: 'ADMIN' }) })
    )
    expect(tx.roleChangeLog.create).toHaveBeenCalled()
  })
})

describe('blockUser', () => {
  it('throws when blocking would leave 0 non-blocked SUPERADMINs', async () => {
    prismaMock.user.findFirst.mockResolvedValue({ id: 'target-1', role: 'SUPERADMIN', deletedAt: null, blockedAt: null })
    prismaMock.user.count.mockResolvedValue(1)
    await expect(blockUser('target-1')).rejects.toThrow()
  })

  it('throws when blocking self', async () => {
    await expect(blockUser('su-1')).rejects.toThrow()
  })

  it('calls user.update with blockedAt when target is not SUPERADMIN', async () => {
    prismaMock.user.findFirst.mockResolvedValue({ id: 'target-1', role: 'USER', deletedAt: null, blockedAt: null })
    prismaMock.user.update.mockResolvedValue({})
    await blockUser('target-1')
    expect(prismaMock.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ blockedAt: expect.any(Date) }) })
    )
  })
})

describe('blockUser — revokes the blocked user’s sessions', () => {
  it('bumps sessionVersion in the same update as blockedAt', async () => {
    prismaMock.user.findFirst.mockResolvedValue({ id: 'target-1', role: 'ADMIN', deletedAt: null, blockedAt: null })
    prismaMock.user.update.mockResolvedValue({})
    await blockUser('target-1')
    expect(prismaMock.user.update).toHaveBeenCalledTimes(1)
    expect(prismaMock.user.update).toHaveBeenCalledWith({
      where: { id: 'target-1' },
      data: { blockedAt: expect.any(Date), sessionVersion: { increment: 1 } },
    })
  })

  it('self-block is still rejected without any update', async () => {
    await expect(blockUser('su-1')).rejects.toThrow()
    expect(prismaMock.user.update).not.toHaveBeenCalled()
  })

  it('blocking the last active SUPERADMIN is still rejected without any update', async () => {
    prismaMock.user.findFirst.mockResolvedValue({ id: 'target-1', role: 'SUPERADMIN', deletedAt: null, blockedAt: null })
    prismaMock.user.count.mockResolvedValue(1)
    await expect(blockUser('target-1')).rejects.toThrow()
    expect(prismaMock.user.update).not.toHaveBeenCalled()
  })
})

describe('unblockUser', () => {
  it('calls user.update with blockedAt: null', async () => {
    prismaMock.user.update.mockResolvedValue({})
    await unblockUser('target-1')
    expect(prismaMock.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { blockedAt: null } })
    )
  })
})

describe('ADMIN permissions — can block, cannot delete or change roles', () => {
  beforeEach(() => {
    authMock.mockResolvedValue(ADMIN_SESSION)
    prismaMock.user.update.mockResolvedValue({})
  })

  it('ADMIN can block a USER', async () => {
    await blockUser('target-1')
    expect(prismaMock.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ blockedAt: expect.any(Date) }) })
    )
  })

  it('ADMIN can unblock a USER', async () => {
    prismaMock.user.findFirst.mockResolvedValue({ id: 'target-1', role: 'USER', deletedAt: null, blockedAt: new Date() })
    await unblockUser('target-1')
    expect(prismaMock.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { blockedAt: null } })
    )
  })

  it('ADMIN cannot block a SUPERADMIN', async () => {
    prismaMock.user.findFirst.mockResolvedValue({ id: 'target-1', role: 'SUPERADMIN', deletedAt: null, blockedAt: null })
    await expect(blockUser('target-1')).rejects.toThrow('Недостаточно прав')
    expect(prismaMock.user.update).not.toHaveBeenCalled()
  })

  it('ADMIN cannot unblock a SUPERADMIN', async () => {
    prismaMock.user.findFirst.mockResolvedValue({ id: 'target-1', role: 'SUPERADMIN', deletedAt: null, blockedAt: new Date() })
    await expect(unblockUser('target-1')).rejects.toThrow('Недостаточно прав')
    expect(prismaMock.user.update).not.toHaveBeenCalled()
  })

  it('ADMIN cannot change a role, and nothing is written', async () => {
    await expect(changeUserRole('target-1', 'ADMIN')).rejects.toThrow('Недостаточно прав')
    expect(prismaMock.$transaction).not.toHaveBeenCalled()
  })

  it('ADMIN cannot delete a user', async () => {
    await expect(deleteUser('target-1')).rejects.toThrow('Недостаточно прав')
    expect(prismaMock.user.update).not.toHaveBeenCalled()
  })
})

describe('deleteUser (SUPERADMIN)', () => {
  beforeEach(() => {
    prismaMock.user.update.mockResolvedValue({})
  })

  it('soft-deletes and bumps sessionVersion in one update', async () => {
    await deleteUser('target-1')
    expect(prismaMock.user.update).toHaveBeenCalledTimes(1)
    expect(prismaMock.user.update).toHaveBeenCalledWith({
      where: { id: 'target-1' },
      data: { deletedAt: expect.any(Date), sessionVersion: { increment: 1 } },
    })
  })

  it('rejects self-delete without any update', async () => {
    await expect(deleteUser('su-1')).rejects.toThrow()
    expect(prismaMock.user.update).not.toHaveBeenCalled()
  })

  it('rejects deleting the last SUPERADMIN without any update', async () => {
    prismaMock.user.findFirst.mockResolvedValue({ id: 'target-1', role: 'SUPERADMIN', deletedAt: null, blockedAt: null })
    prismaMock.user.count.mockResolvedValue(1)
    await expect(deleteUser('target-1')).rejects.toThrow()
    expect(prismaMock.user.update).not.toHaveBeenCalled()
  })

  it('throws when the user is already deleted or missing', async () => {
    prismaMock.user.findFirst.mockResolvedValue(null)
    await expect(deleteUser('target-1')).rejects.toThrow('Пользователь не найден')
  })
})

describe('self-protection — the only SUPERADMIN', () => {
  beforeEach(() => {
    prismaMock.user.findFirst.mockResolvedValue({ id: 'su-1', role: 'SUPERADMIN', deletedAt: null, blockedAt: null })
    prismaMock.user.count.mockResolvedValue(1)
  })

  it('cannot delete themselves', async () => {
    await expect(deleteUser('su-1')).rejects.toThrow('Нельзя удалить себя')
    expect(prismaMock.user.update).not.toHaveBeenCalled()
  })

  it('cannot demote themselves to ADMIN', async () => {
    await expect(changeUserRole('su-1', 'ADMIN')).rejects.toThrow('Нельзя изменить собственную роль')
    expect(prismaMock.$transaction).not.toHaveBeenCalled()
  })

  it('cannot change their own role even when other SUPERADMINs exist', async () => {
    prismaMock.user.count.mockResolvedValue(3)
    await expect(changeUserRole('su-1', 'USER')).rejects.toThrow('Нельзя изменить собственную роль')
    expect(prismaMock.$transaction).not.toHaveBeenCalled()
  })
})

describe('self-protection — ADMIN', () => {
  beforeEach(() => {
    authMock.mockResolvedValue(ADMIN_SESSION)
    prismaMock.user.findFirst.mockResolvedValue({ id: 'a-1', role: 'ADMIN', deletedAt: null, blockedAt: null })
  })

  it('cannot block themselves', async () => {
    await expect(blockUser('a-1')).rejects.toThrow('Нельзя заблокировать себя')
    expect(prismaMock.user.update).not.toHaveBeenCalled()
  })

  it.each(['SUPERADMIN', 'USER'] as const)('cannot change their own role to %s', async (role) => {
    await expect(changeUserRole('a-1', role)).rejects.toThrow('Недостаточно прав')
    expect(prismaMock.$transaction).not.toHaveBeenCalled()
  })
})

describe('every mutation refreshes /admin/users', () => {
  it.each([
    ['changeUserRole', () => changeUserRole('target-1', 'ADMIN')],
    ['blockUser',      () => blockUser('target-1')],
    ['unblockUser',    () => unblockUser('target-1')],
    ['deleteUser',     () => deleteUser('target-1')],
  ])('%s calls revalidatePath', async (_name, run) => {
    prismaMock.user.update.mockResolvedValue({})
    await run()
    expect(revalidatePathMock).toHaveBeenCalledWith('/admin/users')
  })
})
