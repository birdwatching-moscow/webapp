import bcrypt from 'bcryptjs'
import type { PrismaClient } from '@/generated/prisma/client'
import { assertLocalDatabase } from '@/perf/scripts/lib/guards'
import { connectLocalDb, isMain, loadLocalEnv, runMain } from '@/perf/scripts/lib/cli'
import {
  E2E_BIRDID,
  E2E_EXPEDITION,
  E2E_GUIDE_NAME,
  E2E_ORDERS,
  E2E_STARTS_AT,
  E2E_TEST_EMAIL_DOMAIN,
  E2E_USERS,
  E2E_WALKS,
  P3_BUYER,
  P3_GUIDE,
  P3_ISSUE_ORDER,
  P3_MARKER,
  P3_SOLD_ORDER,
  P3_SOLD_WALK,
} from './fixtures/seedData'

// The fixed world the E2E suite runs against (pnpm e2e:seed). Local DB only. Reset-based: it first deletes
// everything it owns, plus anything a test run created for its users or walks, so every run starts the same.
// Fixed dates (no "now"), so two runs write exactly the same rows.

const SEEDED_AT = new Date('2026-01-01T00:00:00.000Z')
const STARTS_AT = new Date(E2E_STARTS_AT)
const WALK_HOURS = 3
const EXPEDITION_DAYS = 3
const EXPEDITION_SPOTS = 20
const MS_PER_HOUR = 3_600_000
const MS_PER_DAY = 86_400_000
const GUIDE_SORT_ORDER = 9999
const TICKETS_PER_ORDER = 1
/**
 * Fixed bcrypt salt (cost 4: test-only, fast): two runs write identical admin rows, and no hash is
 * committed. Real admin passwords are hashed by the app with its own cost and a random salt.
 */
const TEST_BCRYPT_SALT = '$2b$04$e2eSeedFixedSaltForTst.'
/** An image the app already serves, so next/image needs no remote host. */
const COVER = '/images/parks/gbs.jpg'

export type SeedEnv = { databaseUrl?: string }

type SeedOptions = { prisma: PrismaClient; env: SeedEnv }

const testEmails = { email: { endsWith: E2E_TEST_EMAIL_DOMAIN } }
const userIds = E2E_USERS.map((u) => u.id)
const userEmails = E2E_USERS.map((u) => u.email)
const SEEDED_WALKS = [...E2E_WALKS, P3_SOLD_WALK]
const walkIds = SEEDED_WALKS.map((w) => w.id)
const walkSlugs = SEEDED_WALKS.map((w) => w.slug)
/** Everything the admin-edit project names (e2e-p3): created walks, FAQ entries, team members. */
const p3Walk = { walk: { title: { startsWith: P3_MARKER } } }

/** Children before parents; nothing that is not E2E data is touched. */
async function reset(prisma: PrismaClient): Promise<void> {
  // Left behind by the login and form tests (every email a test uses is under the test domain)
  await prisma.loginCode.deleteMany({ where: testEmails })
  await prisma.adminLoginChallenge.deleteMany({ where: testEmails })
  await prisma.request.deleteMany({ where: testEmails })
  await prisma.passwordResetToken.deleteMany({ where: { userId: { in: userIds } } })
  await prisma.roleChangeLog.deleteMany({
    where: { OR: [{ targetUserId: { in: userIds } }, { changedByUserId: { in: userIds } }] },
  })

  await prisma.ticket.deleteMany({ where: { OR: [{ userId: { in: userIds } }, { walkId: { in: walkIds } }, p3Walk] } })
  await prisma.orderItem.deleteMany({
    where: { OR: [{ order: { userId: { in: userIds } } }, { walkId: { in: walkIds } }, p3Walk] },
  })
  await prisma.order.deleteMany({ where: { userId: { in: userIds } } })

  // e2e-p4-login: reset tokens of accounts a test created (deleted with the seeded users below)
  await prisma.passwordResetToken.deleteMany({ where: { user: testEmails } })

  await prisma.ticketType.deleteMany({ where: { OR: [{ walkId: { in: walkIds } }, p3Walk] } })
  await prisma.walk.deleteMany({
    where: { OR: [{ id: { in: walkIds } }, { slug: { in: walkSlugs } }, { title: { startsWith: P3_MARKER } }] },
  })
  await prisma.faq.deleteMany({ where: { question: { startsWith: P3_MARKER } } })

  const expedition = { slug: E2E_EXPEDITION.slug }
  await prisma.request.deleteMany({ where: { expedition } })
  await prisma.expeditionDay.deleteMany({ where: { expedition } })
  await prisma.expeditionTicketType.deleteMany({ where: { expedition } })
  await prisma.expedition.deleteMany({ where: { OR: [expedition, { id: E2E_EXPEDITION.id }] } })

  await prisma.birdIdTicketType.deleteMany({ where: { birdIdId: E2E_BIRDID.id } })
  await prisma.birdId.deleteMany({ where: { id: E2E_BIRDID.id } })

  // e2e-p3c: expeditions made by admin-edit tests (and their children), before the team members that guide them
  const p3Expedition = { expedition: { title: { startsWith: P3_MARKER } } }
  await prisma.request.deleteMany({ where: p3Expedition })
  await prisma.expeditionDay.deleteMany({ where: p3Expedition })
  await prisma.expeditionTicketType.deleteMany({ where: p3Expedition })
  await prisma.expedition.deleteMany({ where: { title: { startsWith: P3_MARKER } } })

  await prisma.teamMember.deleteMany({ where: { OR: [{ name: E2E_GUIDE_NAME }, { name: { startsWith: P3_MARKER } }] } })

  // Also every account a test created under the test domain (a finished registration, a throwaway admin)
  await prisma.user.deleteMany({ where: { OR: [{ id: { in: userIds } }, { email: { in: userEmails } }, testEmails] } })
}

export async function seed({ prisma, env }: SeedOptions): Promise<void> {
  assertLocalDatabase(env.databaseUrl)

  await reset(prisma)

  const guide = await prisma.teamMember.create({
    data: { name: E2E_GUIDE_NAME, photoUrl: COVER, profileLinks: [], sortOrder: GUIDE_SORT_ORDER },
  })

  for (const user of E2E_USERS) {
    const admin = 'password' in user
    await prisma.user.create({
      data: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        sessionVersion: 0,
        blockedAt: null,
        passwordHash: admin ? bcrypt.hashSync(user.password, TEST_BCRYPT_SALT) : null,
        passwordResetRequired: admin ? user.passwordResetRequired : false,
      },
    })
  }

  for (const walk of E2E_WALKS) {
    await prisma.walk.create({
      data: {
        id: walk.id,
        slug: walk.slug,
        title: walk.title,
        description: 'Тестовая прогулка для E2E-тестов.',
        startsAt: STARTS_AT,
        endsAt: new Date(STARTS_AT.getTime() + WALK_HOURS * MS_PER_HOUR),
        location: 'Главный ботанический сад',
        priceKopecks: walk.priceKopecks,
        capacity: walk.capacity,
        guideId: guide.id,
        status: 'ACTIVE',
        coverPhotoUrl: COVER,
        publishedAt: SEEDED_AT,
        ticketTypes: {
          create: walk.ticketTypes.map((type, sortOrder) => ({
            id: type.id,
            name: type.name,
            priceKopecks: type.priceKopecks,
            capacity: walk.capacity,
            sortOrder,
          })),
        },
      },
    })
  }

  for (const order of E2E_ORDERS) {
    const walk = E2E_WALKS.find((w) => w.id === order.walkId)!
    await prisma.order.create({
      data: {
        id: order.id,
        userId: order.userId,
        status: 'PAID',
        totalKopecks: walk.priceKopecks * TICKETS_PER_ORDER,
        yooKassaPaymentId: `stub_e2e_seed_${order.id}`,
        expiresAt: SEEDED_AT,
        paidAt: SEEDED_AT,
        orderItems: {
          create: [{
            walkId: walk.id,
            quantity: TICKETS_PER_ORDER,
            unitPriceKopecks: walk.priceKopecks,
            ticketTypeName: walk.ticketTypes[0].name,
          }],
        },
      },
    })
    await prisma.ticket.create({
      data: { id: order.ticketId, orderId: order.id, userId: order.userId, walkId: walk.id },
    })
  }

  await prisma.expedition.create({
    data: {
      id: E2E_EXPEDITION.id,
      slug: E2E_EXPEDITION.slug,
      title: E2E_EXPEDITION.title,
      description: 'Тестовая экспедиция для E2E-тестов.',
      startsAt: STARTS_AT,
      endsAt: new Date(STARTS_AT.getTime() + EXPEDITION_DAYS * MS_PER_DAY),
      totalSpots: EXPEDITION_SPOTS,
      spotsLeft: EXPEDITION_SPOTS,
      status: 'ACTIVE',
      coverPhotoUrl: COVER,
      durationDays: EXPEDITION_DAYS,
      includedItems: [],
      excludedItems: [],
      publishedAt: SEEDED_AT,
      guides: { connect: [{ id: guide.id }] },
      days: { create: [{ dayNumber: 1, title: 'День 1', description: 'Наблюдения.' }] },
    },
  })

  await seedBirdId(prisma)
  await seedP3(prisma)
}

/** e2e-p3: the sold walk and its guide and order, used only by the admin-edit project. */
async function seedP3(prisma: PrismaClient): Promise<void> {
  await prisma.teamMember.create({
    data: { id: P3_GUIDE.id, name: P3_GUIDE.name, photoUrl: COVER, profileLinks: [], sortOrder: GUIDE_SORT_ORDER },
  })
  const startsAt = new Date(P3_SOLD_WALK.startsAt)
  await prisma.walk.create({
    data: {
      id: P3_SOLD_WALK.id,
      slug: P3_SOLD_WALK.slug,
      title: P3_SOLD_WALK.title,
      subtitle: 'Подзаголовок E2E',
      description: 'Прогулка для тестов админки.',
      startsAt,
      endsAt: new Date(startsAt.getTime() + WALK_HOURS * MS_PER_HOUR),
      location: 'Главный ботанический сад',
      priceKopecks: P3_SOLD_WALK.priceKopecks,
      capacity: P3_SOLD_WALK.capacity,
      guideId: P3_GUIDE.id,
      status: 'ACTIVE',
      coverPhotoUrl: COVER,
      coverPhotoCredit: 'Фото: E2E',
      ticketDateTime: '31 декабря · 21:00',
      meetingPoint: 'У входа',
      directions: 'Метро',
      accompaniment: 'Гид E2E',
      importantInfo: 'Возьмите бинокль',
      publishedAt: SEEDED_AT,
      ticketTypes: {
        create: P3_SOLD_WALK.ticketTypes.map((type, sortOrder) => ({
          id: type.id, name: type.name, priceKopecks: type.priceKopecks, capacity: P3_SOLD_WALK.capacity, sortOrder,
        })),
      },
    },
  })
  await prisma.order.create({
    data: {
      id: P3_SOLD_ORDER.id,
      userId: P3_BUYER.id,
      status: 'PAID',
      totalKopecks: P3_SOLD_WALK.priceKopecks * TICKETS_PER_ORDER,
      yooKassaPaymentId: `stub_e2e_seed_${P3_SOLD_ORDER.id}`,
      expiresAt: SEEDED_AT,
      paidAt: SEEDED_AT,
      orderItems: {
        create: [{
          walkId: P3_SOLD_WALK.id,
          quantity: TICKETS_PER_ORDER,
          unitPriceKopecks: P3_SOLD_WALK.priceKopecks,
          ticketTypeName: P3_SOLD_WALK.ticketTypes[0].name,
        }],
      },
    },
  })
  await prisma.ticket.create({
    data: { id: P3_SOLD_ORDER.ticketId, orderId: P3_SOLD_ORDER.id, userId: P3_BUYER.id, walkId: P3_SOLD_WALK.id },
  })
  // Paid, but its ticket was never issued: the walk was full (the oversold case the admin resolves)
  await prisma.order.create({
    data: {
      id: P3_ISSUE_ORDER.id,
      userId: P3_ISSUE_ORDER.userId,
      status: 'PAID',
      totalKopecks: P3_SOLD_WALK.priceKopecks,
      yooKassaPaymentId: `stub_e2e_seed_${P3_ISSUE_ORDER.id}`,
      expiresAt: SEEDED_AT,
      paidAt: SEEDED_AT,
      paymentIssue: P3_ISSUE_ORDER.paymentIssue,
      orderItems: {
        create: [{ walkId: P3_SOLD_WALK.id, quantity: 1, unitPriceKopecks: P3_SOLD_WALK.priceKopecks, ticketTypeName: P3_SOLD_WALK.ticketTypes[0].name }],
      },
    },
  })
}

async function seedBirdId(prisma: PrismaClient): Promise<void> {
  await prisma.birdId.create({
    data: { id: E2E_BIRDID.id, title: E2E_BIRDID.title, registrationOpen: false, includedInPrice: [], notIncluded: [] },
  })
}

async function main(): Promise<void> {
  loadLocalEnv()
  const prisma = await connectLocalDb()
  try {
    await seed({ prisma, env: { databaseUrl: process.env.DATABASE_URL } })
    console.log(`✔ E2E data seeded: ${E2E_USERS.length} users, ${E2E_WALKS.length} walks, ${E2E_ORDERS.length} paid orders`)
  } finally {
    await prisma.$disconnect()
  }
}

if (isMain(import.meta.url)) runMain(main)
