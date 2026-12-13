import { pathToFileURL } from 'node:url'
import { config } from 'dotenv'
import type { PrismaClient } from '@/generated/prisma/client'
import { assertLocalDatabase } from './guards'

/** True when the module is the script node/tsx was started with (not when a test imports it). */
export const isMain = (moduleUrl: string): boolean =>
  process.argv[1] !== undefined && moduleUrl === pathToFileURL(process.argv[1]).href

/** The env the local app runs with. */
export const loadLocalEnv = (): void => {
  config({ path: '.env.local', quiet: true })
}

/** A Prisma client for the local DB only; the guard runs before any connection is made. */
export async function connectLocalDb(): Promise<PrismaClient> {
  assertLocalDatabase(process.env.DATABASE_URL)
  const { PrismaClient } = await import('@/generated/prisma/client')
  const { PrismaPg } = await import('@prisma/adapter-pg')
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) })
}

/** Runs a script's main, prints a failure without a stack trace and exits 1. */
export function runMain(main: () => Promise<void>): void {
  main().catch((err: unknown) => {
    console.error(`✖ ${err instanceof Error ? err.message : String(err)}`)
    process.exit(1)
  })
}
