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

/** A checkout rush creates one payment per winning buyer: only with a YooKassa test shop. Never echoes the key. */
export function assertTestYooKassaKey(secretKey: string | undefined): void {
  if (!secretKey?.startsWith('test_')) {
    throw new Error('YOOKASSA_SECRET_KEY must be a YooKassa test-shop key (test_…); refusing to create real payments')
  }
}

/**
 * A checkout rush creates one payment per winner. Safe when the app runs the built-in stub
 * (`YOOKASSA_MODE` unset or `stub`, the default in lib/env.ts), or live mode with a test shop.
 */
export function assertSafePayments({ mode, secretKey }: { mode?: string; secretKey?: string }): void {
  if (mode === undefined || mode === '' || mode === 'stub') return
  if (mode !== 'live') throw new Error(`YOOKASSA_MODE must be stub or live, got ${mode}`)
  assertTestYooKassaKey(secretKey)
}
