import type { PrismaClient } from '@/generated/prisma/client'
import { assertLocalDatabase } from './lib/guards'
import { connectLocalDb, isMain, loadLocalEnv, runMain } from './lib/cli'

/** Every record the perf scripts create carries one of these markers; cleanup deletes nothing else. */
export const PERF_EMAIL_SUFFIX = '@perf.test'
export const PERF_SLUG_PREFIX = 'perf-'
export const PERF_GUIDE_NAME = 'Perf Guide'

/** Removes all perf-tagged data from the local DB, children before parents. */
export async function cleanup(prisma: PrismaClient, env: { databaseUrl?: string }): Promise<void> {
  assertLocalDatabase(env.databaseUrl)

  const perfUser = { email: { endsWith: PERF_EMAIL_SUFFIX } }
  const perfSlug = { slug: { startsWith: PERF_SLUG_PREFIX } }

  // Tickets and order items of perf buyers, plus anything bought for a perf walk.
  // Orders are deleted only for perf buyers: another account's order is never removed.
  await prisma.ticket.deleteMany({ where: { OR: [{ user: perfUser }, { walk: perfSlug }] } })
  await prisma.orderItem.deleteMany({ where: { OR: [{ order: { user: perfUser } }, { walk: perfSlug }] } })
  await prisma.order.deleteMany({ where: { user: perfUser } })

  await prisma.ticketType.deleteMany({ where: { walk: perfSlug } })
  await prisma.walk.deleteMany({ where: perfSlug })

  await prisma.request.deleteMany({ where: { expedition: perfSlug } })
  await prisma.expeditionDay.deleteMany({ where: { expedition: perfSlug } })
  await prisma.expeditionTicketType.deleteMany({ where: { expedition: perfSlug } })
  await prisma.expedition.deleteMany({ where: perfSlug })

  await prisma.teamMember.deleteMany({ where: { name: PERF_GUIDE_NAME } })
  await prisma.user.deleteMany({ where: perfUser })
}

async function main(): Promise<void> {
  loadLocalEnv()
  const prisma = await connectLocalDb()
  try {
    await cleanup(prisma, { databaseUrl: process.env.DATABASE_URL })
    console.log('✔ perf data removed')
  } finally {
    await prisma.$disconnect()
  }
}

if (isMain(import.meta.url)) runMain(main)
