/**
 * Local preview data for «Откуда покупатели» (order-source-tracking, visitor-conversion): writes sample
 * sources onto the existing PAID orders, cycling through SAMPLES (every UNKNOWN_EVERY-th order is left
 * without a source), and sample visitor counts for the last VISIT_DAYS days (re-running adds nothing new).
 * Run: pnpm exec tsx --env-file=.env.local scripts/seed-order-sources.ts
 * Local DB only — refuses any DATABASE_URL that is not on localhost.
 */
import { PrismaClient } from '../generated/prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'

const connectionString = process.env.DATABASE_URL
if (!connectionString) throw new Error('DATABASE_URL is not set')
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(connectionString)) throw new Error('Refusing: DATABASE_URL is not a local database')

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) })

const UNKNOWN_EVERY = 5

type Sample = { source: string | null; medium: string | null; campaign: string | null; referrerHost: string | null }

const SAMPLES: Sample[] = [
  { source: 'telegram', medium: 'post', campaign: 'dekabr-progulki', referrerHost: 't.me' },
  { source: 'telegram', medium: 'story', campaign: 'dekabr-progulki', referrerHost: null },
  { source: 'vk', medium: 'post', campaign: 'dekabr-progulki', referrerHost: 'vk.com' },
  { source: null, medium: null, campaign: null, referrerHost: 'yandex.ru' },
  { source: 'podcast', medium: 'bio', campaign: null, referrerHost: null },
  { source: 'partner-ecocenter', medium: 'qr', campaign: 'birdid-vesna-2027', referrerHost: null },
  { source: 'email', medium: 'newsletter', campaign: 'podarochnye-sertifikaty', referrerHost: null },
  { source: null, medium: null, campaign: null, referrerHost: 't.me' },
]

const VISIT_DAYS = 10
const MS_PER_DAY = 24 * 60 * 60 * 1000

/** Visitors per day for each sample key (index in SAMPLES); keys not listed get no visits. */
const DAILY_VISITORS: [sampleIndex: number, perDay: number][] = [[0, 30], [1, 8], [2, 12], [3, 5], [4, 3], [5, 2], [6, 6]]

const seedVisits = async () => {
  const today = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate())
  const rows = Array.from({ length: VISIT_DAYS }, (_, d) => new Date(today - d * MS_PER_DAY)).flatMap(day =>
    DAILY_VISITORS.map(([i, count]) => {
      const { source, medium, campaign, referrerHost } = SAMPLES[i]
      return { day, source: source ?? '', medium: medium ?? '', campaign: campaign ?? '', referrerHost: referrerHost ?? '', count }
    }))
  const { count } = await prisma.sourceVisit.createMany({ data: rows, skipDuplicates: true })
  console.log(`Added ${count} visitor rows for the last ${VISIT_DAYS} days.`)
}

const NONE: Sample = { source: null, medium: null, campaign: null, referrerHost: null }

async function main() {
  const orders = await prisma.order.findMany({ where: { status: 'PAID' }, select: { id: true }, orderBy: { createdAt: 'asc' } })
  await seedVisits()
  if (orders.length === 0) {
    console.log('No PAID orders to tag — buy a ticket locally first (or run scripts/sell-out-walk.ts).')
    return
  }

  let sample = 0
  for (const [i, order] of orders.entries()) {
    const data = (i + 1) % UNKNOWN_EVERY === 0 ? NONE : SAMPLES[sample++ % SAMPLES.length]
    await prisma.order.update({ where: { id: order.id }, data })
  }
  console.log(`Tagged ${orders.length} PAID orders (every ${UNKNOWN_EVERY}th left without a source).`)
}

main()
  .catch((err: unknown) => {
    console.error(err)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
