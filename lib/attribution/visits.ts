import { createAppLogger } from '@/lib/appLogger'
import { moscowToday } from '@/lib/admin/analytics/range'
import { _resetStoreForTesting, checkVisitRateLimit } from '@/lib/rateLimit'
import type { Attribution } from './capture'
import { MAX_VISIT_ROWS_PER_DAY, OVERFLOW_SOURCE } from './constants'

const log = createAppLogger('source-visit')

/** `''` stands for "absent": Postgres treats NULLs as distinct in the unique key. */
const ABSENT = ''

type VisitKey = { source: string; medium: string; campaign: string; referrerHost: string }

const OVERFLOW_KEY: VisitKey = { source: OVERFLOW_SOURCE, medium: ABSENT, campaign: ABSENT, referrerHost: ABSENT }

/** Keys seen today in this process; resets on the Moscow day change (and on restart). */
const seen = { day: '', keys: new Set<string>() }

const toKey = (a: Attribution): VisitKey => ({
  source: a.source ?? ABSENT,
  medium: a.medium ?? ABSENT,
  campaign: a.campaign ?? ABSENT,
  referrerHost: a.referrerHost ?? ABSENT,
})

/** The key to count under: its own, or the overflow bucket once the day's distinct-key cap is reached. */
const capped = (key: VisitKey, day: string): VisitKey => {
  if (seen.day !== day) {
    seen.day = day
    seen.keys.clear()
  }
  const id = [key.source, key.medium, key.campaign, key.referrerHost].join('\u0000')
  if (seen.keys.has(id)) return key
  if (seen.keys.size >= MAX_VISIT_ROWS_PER_DAY) return OVERFLOW_KEY
  seen.keys.add(id)
  return key
}

const getPrisma = async () => (await import('@/lib/prisma')).prisma

/**
 * +1 visitor for this source on today's Moscow date. Called un-awaited from middleware when it writes
 * the bw_src cookie. One atomic statement, values as parameters. Never throws or rejects; the IP is
 * only a rate-limit key and is never stored or logged.
 */
export const recordVisit = async (attribution: Attribution, ip: string): Promise<void> => {
  try {
    if (!checkVisitRateLimit(ip).allowed) return
    const day = moscowToday()
    const k = capped(toKey(attribution), day)
    const prisma = await getPrisma()
    await prisma.$executeRaw`
      INSERT INTO "SourceVisit" ("day", "source", "medium", "campaign", "referrerHost", "count")
      VALUES (${day}::date, ${k.source}, ${k.medium}, ${k.campaign}, ${k.referrerHost}, 1)
      ON CONFLICT ("day", "source", "medium", "campaign", "referrerHost")
      DO UPDATE SET "count" = "SourceVisit"."count" + 1`
  } catch (err) {
    // Name and Prisma code only: a DB error text can echo the values written
    const code = err && typeof err === 'object' && 'code' in err ? String(err.code) : undefined
    log.error('source visit not recorded', { err: err instanceof Error ? err.name : 'unknown', code })
  }
}

export const _resetVisitLimitsForTesting = (): void => {
  _resetStoreForTesting()
  seen.day = ''
  seen.keys.clear()
}
