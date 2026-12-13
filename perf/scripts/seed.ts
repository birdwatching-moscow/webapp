import { mkdir, writeFile } from 'node:fs/promises'
import { encode } from 'next-auth/jwt'
import type { PrismaClient } from '@/generated/prisma/client'
import { SESSION_MAX_AGE_SECONDS } from '@/lib/constants'
import { assertLocalDatabase, assertSafePayments } from './lib/guards'
import { connectLocalDb, isMain, loadLocalEnv, runMain } from './lib/cli'
import { DATA_DIR, USERS_FILE } from './lib/paths'
import { cleanup, PERF_EMAIL_SUFFIX, PERF_GUIDE_NAME, PERF_SLUG_PREFIX } from './cleanup'

export const CHECKOUT_WALK_SLUG = `${PERF_SLUG_PREFIX}checkout-walk`
/** Auth.js session cookie on plain HTTP; it is also the salt the app decodes the JWT with. */
export const SESSION_COOKIE_NAME = 'authjs.session-token'

const DEFAULT_BUYERS = 50
const DEFAULT_SEATS = 10
const BROWSE_WALKS = 12
const BROWSE_EXPEDITIONS = 3
const BROWSE_WALK_CAPACITY = 20
const CHECKOUT_WALK_DAYS_AHEAD = 30
const FIRST_EXPEDITION_DAYS_AHEAD = 60
const EXPEDITION_LENGTH_DAYS = 3
const PRICE_KOPECKS = 150_000
const GUIDE_SORT_ORDER = 9999
const MS_PER_DAY = 86_400_000
/** An image the app already serves, so next/image needs no remote host. */
const COVER = '/images/parks/gbs.jpg'

export type SeedEnv = { databaseUrl?: string; yooKassaMode?: string; yooKassaSecretKey?: string; authSecret?: string }
export type SeededUser = { id: string; email: string; cookie: string }
export type SeedResult = {
  walkId: string
  walkSlug: string
  buyers: number
  seats: number
  seededAt: string
  /** Set by the checkout runner after a rush: holds last 15 min, so a second run needs a fresh seed */
  usedAt: string | null
  users: SeededUser[]
}

type SeedOptions = { prisma: PrismaClient; env: SeedEnv; buyers: number; seats: number; now?: Date }

const daysFrom = (now: Date, days: number) => new Date(now.getTime() + days * MS_PER_DAY)
const pad = (n: number, width: number) => String(n).padStart(width, '0')

/** Fresh perf data in the local DB: browse content, the checkout walk with `seats` seats, `buyers` users + cookies. */
export async function seed({ prisma, env, buyers, seats, now = new Date() }: SeedOptions): Promise<SeedResult> {
  assertLocalDatabase(env.databaseUrl)
  assertSafePayments({ mode: env.yooKassaMode, secretKey: env.yooKassaSecretKey })
  if (!env.authSecret) throw new Error('AUTH_SECRET is not set: the session cookies could not be made')

  await cleanup(prisma, env)

  const guide = await prisma.teamMember.create({
    data: { name: PERF_GUIDE_NAME, photoUrl: COVER, profileLinks: [], sortOrder: GUIDE_SORT_ORDER },
  })

  const walk = (slug: string, title: string, startsAt: Date, capacity: number) =>
    prisma.walk.create({
      data: {
        slug,
        title,
        description: 'Тестовая прогулка для нагрузочного тестирования.',
        startsAt,
        location: 'Главный ботанический сад',
        priceKopecks: PRICE_KOPECKS,
        capacity,
        guideId: guide.id,
        status: 'ACTIVE',
        coverPhotoUrl: COVER,
        publishedAt: now,
        ticketTypes: { create: [{ name: 'Стандартный', priceKopecks: PRICE_KOPECKS, capacity, sortOrder: 0 }] },
      },
    })

  for (let i = 1; i <= BROWSE_WALKS; i++) {
    await walk(`${PERF_SLUG_PREFIX}walk-${pad(i, 2)}`, `Perf: прогулка ${i}`, daysFrom(now, i), BROWSE_WALK_CAPACITY)
  }

  for (let i = 1; i <= BROWSE_EXPEDITIONS; i++) {
    const startsAt = daysFrom(now, FIRST_EXPEDITION_DAYS_AHEAD + i * EXPEDITION_LENGTH_DAYS * 2)
    await prisma.expedition.create({
      data: {
        slug: `${PERF_SLUG_PREFIX}expedition-${i}`,
        title: `Perf: экспедиция ${i}`,
        description: 'Тестовая экспедиция для нагрузочного тестирования.',
        startsAt,
        endsAt: daysFrom(startsAt, EXPEDITION_LENGTH_DAYS),
        totalSpots: BROWSE_WALK_CAPACITY,
        spotsLeft: BROWSE_WALK_CAPACITY,
        status: 'ACTIVE',
        coverPhotoUrl: COVER,
        durationDays: EXPEDITION_LENGTH_DAYS,
        includedItems: [],
        excludedItems: [],
        publishedAt: now,
        guides: { connect: [{ id: guide.id }] },
        days: { create: [{ dayNumber: 1, title: 'День 1', description: 'Наблюдения.' }] },
        ticketTypes: { create: [{ name: 'Стандартный', priceKopecks: PRICE_KOPECKS, capacity: BROWSE_WALK_CAPACITY }] },
      },
    })
  }

  const checkoutWalk = await walk(
    CHECKOUT_WALK_SLUG, 'Perf: последние места', daysFrom(now, CHECKOUT_WALK_DAYS_AHEAD), seats,
  )

  const users: SeededUser[] = []
  for (let i = 1; i <= buyers; i++) {
    const email = `perf-user-${pad(i, 3)}${PERF_EMAIL_SUFFIX}`
    const name = `Perf User ${pad(i, 3)}`
    const user = await prisma.user.create({
      data: { email, name, role: 'USER', sessionVersion: 0 },
      select: { id: true, email: true },
    })
    // The same claims the app's jwt callback writes (auth.config.ts); sessionGuard re-checks them against the row
    const cookie = await encode({
      token: { sub: user.id, id: user.id, email, name, role: 'USER', sessionVersion: 0 },
      secret: env.authSecret,
      salt: SESSION_COOKIE_NAME,
      maxAge: SESSION_MAX_AGE_SECONDS,
    })
    users.push({ id: user.id, email, cookie })
  }

  return {
    walkId: checkoutWalk.id,
    walkSlug: CHECKOUT_WALK_SLUG,
    buyers,
    seats,
    seededAt: now.toISOString(),
    usedAt: null,
    users,
  }
}

const positiveInt = (value: string | undefined, fallback: number, name: string): number => {
  if (value === undefined || value === '') return fallback
  const n = Number(value)
  if (!Number.isInteger(n) || n < 1) throw new Error(`${name} must be a positive integer, got ${value}`)
  return n
}

async function main(): Promise<void> {
  loadLocalEnv()
  const prisma = await connectLocalDb()
  try {
    const result = await seed({
      prisma,
      env: {
        databaseUrl: process.env.DATABASE_URL,
        yooKassaMode: process.env.YOOKASSA_MODE,
        yooKassaSecretKey: process.env.YOOKASSA_SECRET_KEY,
        authSecret: process.env.AUTH_SECRET,
      },
      buyers: positiveInt(process.env.PERF_BUYERS, DEFAULT_BUYERS, 'PERF_BUYERS'),
      seats: positiveInt(process.env.PERF_SEATS, DEFAULT_SEATS, 'PERF_SEATS'),
    })
    await mkdir(DATA_DIR, { recursive: true })
    await writeFile(USERS_FILE, JSON.stringify(result, null, 2))
    console.log(
      `✔ seeded: ${BROWSE_WALKS} walks, ${BROWSE_EXPEDITIONS} expeditions, ` +
        `checkout walk with ${result.seats} seats, ${result.buyers} buyers → perf/.data/users.json`,
    )
  } finally {
    await prisma.$disconnect()
  }
}

if (isMain(import.meta.url)) runMain(main)
