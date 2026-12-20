import { createHash, randomBytes } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { PASSWORD_RESET_TOKEN_TTL_MS } from '@/lib/constants'
import { E2E_TEST_EMAIL_DOMAIN } from '../fixtures/seedData'
import type { TestDb } from './db'

// e2e-p4-login: arrange and read accounts for the login edge cases through `pg` (local database only,
// see db.ts). Children are deleted before their user; nothing outside the test email domain is written.

type Queryable = Pick<TestDb, 'query'>

export type AccountRole = 'USER' | 'ADMIN'

/** A seeded account as e2e/fixtures/seedData.ts describes it; no `password` means a null hash. */
export type SeededAccount = { id: string; email: string; role: AccountRole | 'SUPERADMIN'; password?: string }

export type Credentials = {
  passwordHash: string | null
  passwordResetRequired: boolean
  sessionVersion: number
  blockedAt: Date | null
}

export type ResetTokenRow = { tokenHash: string; expiresAt: Date; usedAt: Date | null }
export type ChallengeRow = { tokenHash: string; expiresAt: Date; usedAt: Date | null }
export type UserRow = Credentials & { id: string; name: string; role: string }

/** Same cost as the seed (TEST_BCRYPT_SALT): tests only, never the app's cost. */
const TEST_BCRYPT_COST = 4
const RESET_TOKEN_BYTES = 32

const hashPassword = (password: string | undefined): string | null =>
  password === undefined ? null : bcrypt.hashSync(password, TEST_BCRYPT_COST)

/** The app stores sha256(raw) and mails the raw token (request-password-reset, reset-password). */
const hashResetToken = (raw: string): string => createHash('sha256').update(raw).digest('hex')

const assertTestEmail = (email: string): void => {
  if (!email.endsWith(E2E_TEST_EMAIL_DOMAIN)) {
    throw new Error(`Refusing to touch ${email}: test accounts end with ${E2E_TEST_EMAIL_DOMAIN}`)
  }
}

/** The seeded state again: no codes, challenges or reset tokens; not blocked; session version 0; its password. */
export async function restoreAccount(db: Queryable, account: SeededAccount): Promise<void> {
  assertTestEmail(account.email)
  await db.query('DELETE FROM "LoginCode" WHERE email = $1', [account.email])
  await db.query('DELETE FROM "AdminLoginChallenge" WHERE email = $1', [account.email])
  await db.query('DELETE FROM "PasswordResetToken" WHERE "userId" = $1', [account.id])
  await db.query(
    `UPDATE "User" SET "blockedAt" = NULL, "sessionVersion" = 0, "passwordResetRequired" = false,
       "passwordHash" = $2, role = $3::"Role", "deletedAt" = NULL WHERE id = $1`,
    [account.id, hashPassword(account.password), account.role],
  )
}

/** Inserts an account under the test domain and returns its id. */
export async function createTestUser(
  db: Queryable,
  { email, name, role, password }: { email: string; name: string; role: AccountRole; password?: string },
): Promise<string> {
  assertTestEmail(email)
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO "User" (id, email, name, role, "passwordHash", "updatedAt")
     VALUES (gen_random_uuid(), $1, $2, $3::"Role", $4, now()) RETURNING id`,
    [email, name, role, hashPassword(password)],
  )
  return rows[0].id
}

/** Deletes a test account and everything the login flow left for it. */
export async function deleteAccountByEmail(db: Queryable, email: string): Promise<void> {
  assertTestEmail(email)
  await db.query('DELETE FROM "LoginCode" WHERE email = $1', [email])
  await db.query('DELETE FROM "AdminLoginChallenge" WHERE email = $1', [email])
  await db.query('DELETE FROM "PasswordResetToken" WHERE "userId" IN (SELECT id FROM "User" WHERE email = $1)', [email])
  await db.query('DELETE FROM "User" WHERE email = $1', [email])
}

export async function blockAccount(db: Queryable, userId: string): Promise<void> {
  await db.query('UPDATE "User" SET "blockedAt" = now() WHERE id = $1', [userId])
}

/** A fresh raw token, as the app draws it; two tests never share one (the hash is unique). */
export const newResetToken = (): string => randomBytes(RESET_TOKEN_BYTES).toString('base64url')

/** Stores a reset token for the raw token a test then opens; valid for the app's TTL unless told otherwise. */
export async function plantResetToken(
  db: Queryable,
  userId: string,
  rawToken: string,
  { expiresAt = new Date(Date.now() + PASSWORD_RESET_TOKEN_TTL_MS), usedAt = null }: { expiresAt?: Date; usedAt?: Date | null } = {},
): Promise<void> {
  await db.query(
    'INSERT INTO "PasswordResetToken" (id, "userId", "tokenHash", "expiresAt", "usedAt") VALUES (gen_random_uuid(), $1, $2, $3, $4)',
    [userId, hashResetToken(rawToken), expiresAt, usedAt],
  )
}

/** The account's reset tokens, oldest first. */
export async function resetTokensFor(db: Queryable, userId: string): Promise<ResetTokenRow[]> {
  const { rows } = await db.query<ResetTokenRow>(
    'SELECT "tokenHash", "expiresAt", "usedAt" FROM "PasswordResetToken" WHERE "userId" = $1 ORDER BY "createdAt"',
    [userId],
  )
  return rows
}

export async function credentialsOf(db: Queryable, userId: string): Promise<Credentials> {
  const { rows } = await db.query<Credentials>(
    'SELECT "passwordHash", "passwordResetRequired", "sessionVersion", "blockedAt" FROM "User" WHERE id = $1',
    [userId],
  )
  if (!rows[0]) throw new Error(`No user ${userId}`)
  return rows[0]
}

/** Admin login challenges for the email (issued after a passed code step), oldest first. */
export async function challengesFor(db: Queryable, email: string): Promise<ChallengeRow[]> {
  const { rows } = await db.query<ChallengeRow>(
    'SELECT "tokenHash", "expiresAt", "usedAt" FROM "AdminLoginChallenge" WHERE email = $1 ORDER BY "createdAt"',
    [email],
  )
  return rows
}

export async function usersByEmail(db: Queryable, email: string): Promise<UserRow[]> {
  const { rows } = await db.query<UserRow>(
    `SELECT id, name, role, "passwordHash", "passwordResetRequired", "sessionVersion", "blockedAt"
     FROM "User" WHERE email = $1`,
    [email],
  )
  return rows
}
