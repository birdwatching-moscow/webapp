import type { Prisma } from '@/generated/prisma/client'

export const USERS_TAB_IDS = ['all', 'USER', 'ADMIN', 'SUPERADMIN', 'blocked'] as const
export type UsersTab = (typeof USERS_TAB_IDS)[number]

const SEARCHLESS_TABS: readonly UsersTab[] = ['ADMIN', 'SUPERADMIN']

export const parseUsersTab = (raw: string | null | undefined): UsersTab =>
  USERS_TAB_IDS.find(id => id === raw) ?? 'all'

export const isSearchable = (tab: UsersTab): boolean => !SEARCHLESS_TABS.includes(tab)

export function buildUsersWhere(tab: UsersTab, rawQ: string): Prisma.UserWhereInput {
  const q = isSearchable(tab) ? rawQ.trim() : ''
  return {
    deletedAt: null,
    ...(tab === 'blocked' ? { blockedAt: { not: null } } : tab !== 'all' ? { role: tab } : {}),
    ...(q && {
      OR: [
        { email: { contains: q, mode: 'insensitive' } },
        { name:  { contains: q, mode: 'insensitive' } },
      ],
    }),
  }
}
