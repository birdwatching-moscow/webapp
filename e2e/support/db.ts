import { hashLoginCode } from '@/lib/login-code'
import { LOGIN_CODE_TTL_MS } from '@/lib/constants'
import { assertLocalDatabase } from '@/perf/scripts/lib/guards'

// Test-side access to the local E2E database (never staging or production). Used to plant a known
// login code in place of the emailed one, and to check what the app stored.
//
// Playwright's loader cannot import the generated Prisma client (it uses import.meta), so the few
// queries the tests need run through `pg`, behind the same model-shaped interface Prisma has. The
// connection is opened only when a test asks for the `db` fixture: the staging smoke run needs none.

type LoginCodeRow = { codeHash: string }

export type TestDb = {
  loginCode: {
    deleteMany(args: { where: { email: string; usedAt: null } }): Promise<unknown>
    create(args: { data: { email: string; codeHash: string; attempts: number; expiresAt: Date } }): Promise<unknown>
    findMany(args: {
      where: { email: string; usedAt: null; expiresAt: { gt: Date } }
      select: { codeHash: true }
    }): Promise<LoginCodeRow[]>
  }
  user: { count(args: { where: { email: string } }): Promise<number> }
  request: { count(args: { where: { email: string } }): Promise<number> }
  /** Raw SQL for the admin-edit helpers (e2e/support/adminDb.ts). */
  query<R extends Record<string, unknown> = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: R[] }>
  $disconnect(): Promise<void>
}

export const assertTestDatabase = (databaseUrl: string | undefined): void => assertLocalDatabase(databaseUrl)

export async function connectTestDb(): Promise<TestDb> {
  assertTestDatabase(process.env.DATABASE_URL)
  const { Pool } = await import('pg')
  const pool = new Pool({ connectionString: process.env.DATABASE_URL })

  return {
    loginCode: {
      deleteMany: ({ where }) =>
        pool.query('DELETE FROM "LoginCode" WHERE email = $1 AND "usedAt" IS NULL', [where.email]),
      create: ({ data }) =>
        pool.query(
          'INSERT INTO "LoginCode" (id, email, "codeHash", attempts, "expiresAt") VALUES (gen_random_uuid(), $1, $2, $3, $4)',
          [data.email, data.codeHash, data.attempts, data.expiresAt],
        ),
      findMany: async ({ where }) =>
        (
          await pool.query<LoginCodeRow>(
            'SELECT "codeHash" FROM "LoginCode" WHERE email = $1 AND "usedAt" IS NULL AND "expiresAt" > $2',
            [where.email, where.expiresAt.gt],
          )
        ).rows,
    },
    user: {
      count: async ({ where }) =>
        Number((await pool.query<{ n: string }>('SELECT count(*) AS n FROM "User" WHERE email = $1', [where.email])).rows[0].n),
    },
    request: {
      count: async ({ where }) =>
        Number((await pool.query<{ n: string }>('SELECT count(*) AS n FROM "Request" WHERE email = $1', [where.email])).rows[0].n),
    },
    query: async <R extends Record<string, unknown>>(sql: string, params: unknown[] = []) =>
      ({ rows: (await pool.query(sql, params)).rows as R[] }),
    $disconnect: () => pool.end(),
  }
}

/**
 * Replaces the email's unused codes with `code`, hashed exactly as the app hashes the one it emails.
 * Call it after the UI has requested a code: the app's request deletes earlier unused codes.
 */
export async function plantLoginCode(db: TestDb, email: string, code: string, now = new Date()): Promise<void> {
  await db.loginCode.deleteMany({ where: { email, usedAt: null } })
  await db.loginCode.create({
    data: {
      email,
      codeHash: hashLoginCode(code),
      attempts: 0,
      expiresAt: new Date(now.getTime() + LOGIN_CODE_TTL_MS),
    },
  })
}

/** Unused, unexpired codes for the email. */
export async function activeLoginCodes(db: TestDb, email: string): Promise<LoginCodeRow[]> {
  return db.loginCode.findMany({
    where: { email, usedAt: null, expiresAt: { gt: new Date() } },
    select: { codeHash: true },
  })
}

/** Contact-form requests stored for the email. */
export async function requestCount(db: TestDb, email: string): Promise<number> {
  return db.request.count({ where: { email } })
}

export async function userExists(db: TestDb, email: string): Promise<boolean> {
  return (await db.user.count({ where: { email } })) > 0
}

/** Older than LOGIN_CODE_TTL_MS by this much: the planted code expired a second ago. */
const EXPIRED_BY_MS = 1_000

/**
 * Like plantLoginCode, but the row's expiresAt has already passed: the app compares it with its own
 * clock, so this is the real expiry path (e2e-p4-login).
 */
export async function plantExpiredLoginCode(db: TestDb, email: string, code: string): Promise<void> {
  await plantLoginCode(db, email, code, new Date(Date.now() - LOGIN_CODE_TTL_MS - EXPIRED_BY_MS))
}

export type LoginCodeState = { codeHash: string; attempts: number; usedAt: Date | null; expiresAt: Date }

/** Every code row of the email, used or not, oldest first. */
export async function loginCodeRows(db: Pick<TestDb, 'query'>, email: string): Promise<LoginCodeState[]> {
  const { rows } = await db.query<LoginCodeState>(
    'SELECT "codeHash", attempts, "usedAt", "expiresAt" FROM "LoginCode" WHERE email = $1 ORDER BY "createdAt"',
    [email],
  )
  return rows
}
