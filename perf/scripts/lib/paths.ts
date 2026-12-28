import { join } from 'node:path'

export const PERF_DIR = join(process.cwd(), 'perf')
export const DATA_DIR = join(PERF_DIR, '.data')
/** Written by perf:seed, read by checkout-rush.js and verify-checkout. Holds session cookies: gitignored. */
export const USERS_FILE = join(DATA_DIR, 'users.json')
