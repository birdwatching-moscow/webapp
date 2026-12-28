const LOCAL_DB_HOSTS = new Set(['localhost', '127.0.0.1'])

/** Perf scripts create and delete data: only ever against the local docker DB. Never echoes credentials. */
export function assertLocalDatabase(databaseUrl: string | undefined): void {
  if (!databaseUrl) throw new Error('DATABASE_URL is not set')
  let host: string
  try {
    host = new URL(databaseUrl).hostname
  } catch {
    throw new Error('DATABASE_URL is not a valid URL')
  }
  if (!LOCAL_DB_HOSTS.has(host)) {
    throw new Error(`Perf scripts only write to a local database; DATABASE_URL points at ${host}`)
  }
}

const SAFE_PAYMENT_MODES = new Set(['stub', 'test'])

/**
 * A checkout rush creates one payment per winner. Safe when the app runs the built-in stub
 * (`ROBOKASSA_MODE` unset or `stub`, the default in lib/env.ts) or Robokassa's test mode (IsTest=1,
 * no money moves); `live` would create real invoices.
 */
export function assertSafePayments({ mode }: { mode?: string }): void {
  if (mode === undefined || mode === '' || SAFE_PAYMENT_MODES.has(mode)) return
  throw new Error(`ROBOKASSA_MODE must be stub or test for perf runs, got ${mode}`)
}
