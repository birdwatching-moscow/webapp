'use server'
import { revalidatePath } from 'next/cache'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { isAdmin, isSuperAdmin } from '@/lib/auth/permissions'
import type { Role } from '@/generated/prisma/client'
import { createAppLogger } from '@/lib/appLogger'

// Audit trail for BetterStack log alerts. Warning level: visible and alertable, but no alert email.
const log = createAppLogger('admin:audit')

async function requireAdmin() {
  const session = await auth()
  if (!session || !isAdmin(session.user.role)) throw new Error('Недостаточно прав')
  return session
}

async function requireSuperAdmin() {
  const session = await auth()
  if (!session || !isSuperAdmin(session.user.role)) throw new Error('Недостаточно прав')
  return session
}

export async function changeUserRole(targetUserId: string, newRole: Role): Promise<void> {
  const session = await requireSuperAdmin()
  if (targetUserId === session.user.id) throw new Error('Нельзя изменить собственную роль')

  const target = await prisma.user.findFirst({ where: { id: targetUserId } })
  if (!target) throw new Error('Пользователь не найден')
  if (target.deletedAt != null) throw new Error('Нельзя изменить роль удалённого пользователя')

  // Guard: don't allow demoting last SUPERADMIN
  if (target.role === 'SUPERADMIN' && newRole !== 'SUPERADMIN') {
    const superAdminCount = await prisma.user.count({ where: { role: 'SUPERADMIN', deletedAt: null } })
    if (superAdminCount <= 1) throw new Error('Нельзя понизить последнего SUPERADMIN')
  }

  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: targetUserId }, data: { role: newRole } })
    await tx.roleChangeLog.create({
      data: {
        targetUserId,
        changedByUserId: session.user.id,
        fromRole: target.role,
        toRole: newRole,
      },
    })
  })
  log.warn('admin action: role changed', {
    actorId: session.user.id, targetUserId, fromRole: target.role, toRole: newRole,
  })
  revalidatePath('/admin/users')
}

export async function blockUser(targetUserId: string): Promise<void> {
  const session = await requireAdmin()
  if (targetUserId === session.user.id) throw new Error('Нельзя заблокировать себя')

  const target = await prisma.user.findFirst({ where: { id: targetUserId } })
  if (!target) throw new Error('Пользователь не найден')

  // ADMIN cannot block SUPERADMIN
  if (!isSuperAdmin(session.user.role) && target.role === 'SUPERADMIN') {
    throw new Error('Недостаточно прав для блокировки SUPERADMIN')
  }

  if (target.role === 'SUPERADMIN') {
    const nonBlockedCount = await prisma.user.count({
      where: { role: 'SUPERADMIN', blockedAt: null, deletedAt: null },
    })
    if (nonBlockedCount <= 1) throw new Error('Нельзя заблокировать последнего активного SUPERADMIN')
  }

  // The bump keeps old sessions dead even after a later unblock
  await prisma.user.update({
    where: { id: targetUserId },
    data: { blockedAt: new Date(), sessionVersion: { increment: 1 } },
  })
  log.warn('admin action: user blocked', { actorId: session.user.id, targetUserId, targetRole: target.role })
  revalidatePath('/admin/users')
}

export async function unblockUser(targetUserId: string): Promise<void> {
  const session = await requireAdmin()

  const target = await prisma.user.findFirst({ where: { id: targetUserId }, select: { role: true } })
  if (!target) throw new Error('Пользователь не найден')
  if (!isSuperAdmin(session.user.role) && target.role === 'SUPERADMIN') {
    throw new Error('Недостаточно прав для разблокировки SUPERADMIN')
  }

  await prisma.user.update({ where: { id: targetUserId }, data: { blockedAt: null } })
  log.warn('admin action: user unblocked', { actorId: session.user.id, targetUserId, targetRole: target.role })
  revalidatePath('/admin/users')
}

export async function deleteUser(targetUserId: string): Promise<void> {
  const session = await requireSuperAdmin()
  if (targetUserId === session.user.id) throw new Error('Нельзя удалить себя')

  const target = await prisma.user.findFirst({ where: { id: targetUserId, deletedAt: null } })
  if (!target) throw new Error('Пользователь не найден')

  if (target.role === 'SUPERADMIN') {
    const count = await prisma.user.count({ where: { role: 'SUPERADMIN', deletedAt: null } })
    if (count <= 1) throw new Error('Нельзя удалить последнего SUPERADMIN')
  }

  await prisma.user.update({
    where: { id: targetUserId },
    data: { deletedAt: new Date(), sessionVersion: { increment: 1 } },
  })
  log.warn('admin action: user deleted', { actorId: session.user.id, targetUserId, targetRole: target.role })
  revalidatePath('/admin/users')
}
