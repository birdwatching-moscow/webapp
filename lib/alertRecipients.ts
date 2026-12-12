import { ADMIN_EMAIL } from '@/lib/constants'

/**
 * Who receives the site's error-alert emails (alertSink).
 *
 * Source of truth: the AlertRecipient table (edited by SUPERADMIN on /admin/alerts).
 * Errors often happen exactly when the DB is down, so the sink must never wait for the DB:
 * the list is cached in memory and refreshed in the background every ALERT_RECIPIENTS_TTL_MS.
 * Empty / never-loaded DB list → ALERT_EMAIL env → ADMIN_EMAIL.
 *
 * Failures are reported with console.warn, never through the app logger: the logger feeds
 * alertSink, which reads this cache — logging an error here would loop.
 */

export const ALERT_RECIPIENTS_TTL_MS = 60_000

/** ALERT_EMAIL (comma-separated) or, if unset/empty, ADMIN_EMAIL. Read on every call — env is not cached. */
export const fallbackAlertRecipients = (): string[] => {
  const fromEnv = (process.env.ALERT_EMAIL ?? '').split(',').map(s => s.trim()).filter(Boolean)
  return fromEnv.length > 0 ? fromEnv : [ADMIN_EMAIL]
}

type CacheOptions = {
  load: () => Promise<string[]>
  now: () => number
  ttlMs: number
  fallback: () => string[]
}

export type RecipientCache = {
  /** Synchronous; never awaits the DB and never throws. */
  getRecipients: () => string[]
  /** Replace the cached list right after a save in this process. */
  setRecipients: (list: string[]) => void
}

export function createRecipientCache({ load, now, ttlMs, fallback }: CacheOptions): RecipientCache {
  let cached: string[] | null = null // null = never loaded successfully
  let lastAttemptAt: number | null = null
  let inFlight = false
  let version = 0

  const startLoad = () => {
    inFlight = true
    lastAttemptAt = now() // set at start, so a failing DB is retried at most once per ttlMs
    const startedAt = version
    let pending: Promise<string[]>
    try {
      pending = load()
    } catch (err) {
      pending = Promise.reject(err)
    }
    pending
      .then(list => {
        if (version === startedAt) cached = list // a newer setRecipients wins over an older load
      })
      .catch((err: unknown) => {
        console.warn('[alert-recipients] could not load recipients, keeping the previous list:', err instanceof Error ? err.message : err)
      })
      .finally(() => {
        inFlight = false
      })
  }

  const getRecipients = (): string[] => {
    try {
      if (!inFlight && (lastAttemptAt === null || now() - lastAttemptAt >= ttlMs)) startLoad()
    } catch {
      // never let a refresh problem break alerting
    }
    return cached && cached.length > 0 ? cached : fallback()
  }

  const setRecipients = (list: string[]) => {
    version += 1
    cached = [...list]
    lastAttemptAt = now()
  }

  return { getRecipients, setRecipients }
}

/**
 * The list as stored in the DB right now (not the cache), for the «Алерты» page and its test email.
 * Empty or unreadable → the server fallback, like the alerts themselves.
 */
export async function readAlertRecipients(): Promise<{ list: string[]; fromAdmin: boolean }> {
  try {
    const list = await loadFromDb()
    if (list.length > 0) return { list, fromAdmin: true }
  } catch {
    // fall through to the server default
  }
  return { list: fallbackAlertRecipients(), fromAdmin: false }
}

async function loadFromDb(): Promise<string[]> {
  // Dynamic import: avoids a logger → alertSink → prisma import cycle at module load.
  const { prisma } = await import('@/lib/prisma')
  const rows = await prisma.alertRecipient.findMany({ select: { email: true }, orderBy: { createdAt: 'asc' } })
  return rows.map(r => r.email)
}

const cache = createRecipientCache({
  load: loadFromDb,
  now: () => Date.now(),
  ttlMs: ALERT_RECIPIENTS_TTL_MS,
  fallback: fallbackAlertRecipients,
})

export const getAlertRecipients = cache.getRecipients
export const setAlertRecipients = cache.setRecipients
