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
