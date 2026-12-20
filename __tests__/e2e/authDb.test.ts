// @vitest-environment node
// bcryptjs hashes with Node's crypto here, as in the helpers.
import { describe, it, expect } from 'vitest'
import { createHash } from 'node:crypto'
import bcrypt from 'bcryptjs'
import {
  blockAccount,
  challengesFor,
  createTestUser,
  credentialsOf,
  deleteAccountByEmail,
  newResetToken,
  plantResetToken,
  resetTokensFor,
  restoreAccount,
  usersByEmail,
} from '@/e2e/support/authDb'
import { P4_FIRST_ADMIN, P4_RESET_ADMIN } from '@/e2e/fixtures/seedData'
import { PASSWORD_RESET_TOKEN_TTL_MS } from '@/lib/constants'

// e2e-p4-login SC11: the login edge-case helpers write what the app would, children first, and only
// ever under the test email domain.

type Query = { sql: string; params: unknown[] }

const recordingDb = (rows: Record<string, unknown>[] = []) => {
  const queries: Query[] = []
  return {
    queries,
    db: { query: async (sql: string, params: unknown[] = []) => { queries.push({ sql, params }); return { rows } } },
  }
}

const tableOf = (sql: string): string => /(?:FROM|INTO|UPDATE)\s+"(\w+)"/.exec(sql)?.[1] ?? ''
const sha256 = (raw: string) => createHash('sha256').update(raw).digest('hex')

describe('restoreAccount', () => {
  it("deletes the account's codes, challenges and reset tokens before it resets the user row", async () => {
    const { db, queries } = recordingDb()

    await restoreAccount(db as never, P4_RESET_ADMIN)

    expect(queries.map(q => `${q.sql.trim().split(/\s+/)[0]} ${tableOf(q.sql)}`)).toEqual([
      'DELETE LoginCode',
      'DELETE AdminLoginChallenge',
      'DELETE PasswordResetToken',
      'UPDATE User',
    ])
    expect(queries[0].params).toContain(P4_RESET_ADMIN.email)
    expect(queries[1].params).toContain(P4_RESET_ADMIN.email)
    expect(queries[2].params).toContain(P4_RESET_ADMIN.id)
  })

  it('unblocks, resets the session version and the reset flag, and restores a bcrypt hash of the password', async () => {
    const { db, queries } = recordingDb()

    await restoreAccount(db as never, P4_RESET_ADMIN)

    const update = queries[3]
    expect(update.sql).toMatch(/"blockedAt"\s*=\s*NULL/)
    expect(update.sql).toMatch(/"sessionVersion"\s*=\s*0/)
    expect(update.sql).toMatch(/"passwordResetRequired"\s*=\s*false/)
    expect(update.params).toContain(P4_RESET_ADMIN.id)
    const hash = update.params.find(p => typeof p === 'string' && p.startsWith('$2')) as string
    expect(bcrypt.compareSync(P4_RESET_ADMIN.password, hash)).toBe(true)
  })

  it('restores a null hash for an account without a password', async () => {
    const { db, queries } = recordingDb()

    await restoreAccount(db as never, P4_FIRST_ADMIN)

    const update = queries[3]
    expect(update.sql).toMatch(/"passwordHash"\s*=\s*\$\d/)
    expect(update.params).toContain(null)
    expect(update.params.some(p => typeof p === 'string' && p.startsWith('$2'))).toBe(false)
  })
})

describe('createTestUser', () => {
  it('inserts a user under the test domain, with a bcrypt hash for an admin', async () => {
    const { db, queries } = recordingDb([{ id: 'u-1' }])

    const id = await createTestUser(db as never, {
      email: 'e2e-x@example.test',
      name: 'E2E X',
      role: 'ADMIN',
      password: 'Some-Admin-Password-1234',
    })

    expect(id).toBe('u-1')
    expect(queries).toHaveLength(1)
    expect(tableOf(queries[0].sql)).toBe('User')
    const hash = queries[0].params.find(p => typeof p === 'string' && p.startsWith('$2')) as string
    expect(bcrypt.compareSync('Some-Admin-Password-1234', hash)).toBe(true)
  })

  it('stores no hash for a user without a password', async () => {
    const { db, queries } = recordingDb([{ id: 'u-2' }])

    await createTestUser(db as never, { email: 'e2e-y@example.test', name: 'E2E Y', role: 'USER' })

    expect(queries[0].params).toContain(null)
  })

  it('refuses an email outside the test domain', async () => {
    const { db, queries } = recordingDb([{ id: 'u-3' }])

    await expect(createTestUser(db as never, { email: 'someone@gmail.com', name: 'X', role: 'USER' })).rejects.toThrow(/example\.test/)
    expect(queries).toEqual([])
  })
})

describe('deleteAccountByEmail', () => {
  it("deletes the email's codes, challenges and reset tokens, then the user", async () => {
    const { db, queries } = recordingDb()

    await deleteAccountByEmail(db as never, 'e2e-z@example.test')

    expect(queries.map(q => `${q.sql.trim().split(/\s+/)[0]} ${tableOf(q.sql)}`)).toEqual([
      'DELETE LoginCode',
      'DELETE AdminLoginChallenge',
      'DELETE PasswordResetToken',
      'DELETE User',
    ])
    for (const q of queries) expect(q.params).toContain('e2e-z@example.test')
  })

  it.each(['someone@gmail.com', 'e2e@example.test.evil.com', 'e2e@EXAMPLE.TEST.ru'])('refuses %s before any query', async (email) => {
    const { db, queries } = recordingDb()

    await expect(deleteAccountByEmail(db as never, email)).rejects.toThrow(/example\.test/)
    expect(queries).toEqual([])
  })
})

describe('blockAccount', () => {
  it("sets the user's blockedAt", async () => {
    const { db, queries } = recordingDb()

    await blockAccount(db as never, P4_RESET_ADMIN.id)

    expect(queries).toHaveLength(1)
    expect(tableOf(queries[0].sql)).toBe('User')
    expect(queries[0].sql).toMatch(/"blockedAt"\s*=\s*now\(\)/)
    expect(queries[0].params).toEqual([P4_RESET_ADMIN.id])
  })
})

describe('plantResetToken', () => {
  it('stores the sha256 hex of the raw token, never the token, valid for the app TTL by default', async () => {
    const { db, queries } = recordingDb()
    const before = Date.now()

    await plantResetToken(db as never, P4_RESET_ADMIN.id, 'raw-token-abc')

    expect(queries).toHaveLength(1)
    expect(tableOf(queries[0].sql)).toBe('PasswordResetToken')
    const [userId, tokenHash, expiresAt, usedAt] = queries[0].params as [string, string, Date, Date | null]
    expect(userId).toBe(P4_RESET_ADMIN.id)
    expect(tokenHash).toBe(sha256('raw-token-abc'))
    expect(queries[0].params).not.toContain('raw-token-abc')
    expect(expiresAt.getTime()).toBeGreaterThanOrEqual(before + PASSWORD_RESET_TOKEN_TTL_MS)
    expect(usedAt).toBeNull()
  })

  it('stores the given times', async () => {
    const { db, queries } = recordingDb()
    const expiresAt = new Date('2026-01-01T00:00:00Z')
    const usedAt = new Date('2026-01-01T00:10:00Z')

    await plantResetToken(db as never, P4_RESET_ADMIN.id, 'raw', { expiresAt, usedAt })

    expect(queries[0].params).toEqual([P4_RESET_ADMIN.id, sha256('raw'), expiresAt, usedAt])
  })
})

describe('newResetToken', () => {
  it('draws a fresh URL-safe token each time (the hash is unique in the table)', () => {
    const tokens = Array.from({ length: 20 }, () => newResetToken())
    expect(new Set(tokens).size).toBe(tokens.length)
    for (const token of tokens) expect(token).toMatch(/^[A-Za-z0-9_-]{32,}$/)
  })
})

describe('readers', () => {
  it.each([
    ['resetTokensFor', () => resetTokensFor, 'PasswordResetToken', P4_RESET_ADMIN.id],
    ['credentialsOf', () => credentialsOf, 'User', P4_RESET_ADMIN.id],
    ['challengesFor', () => challengesFor, 'AdminLoginChallenge', P4_RESET_ADMIN.email],
    ['usersByEmail', () => usersByEmail, 'User', P4_RESET_ADMIN.email],
  ] as const)('%s reads one table for one account', async (_name, reader, table, key) => {
    const { db, queries } = recordingDb([{ any: 1 }])

    await reader()(db as never, key)

    expect(queries).toHaveLength(1)
    expect(queries[0].sql.trim().startsWith('SELECT')).toBe(true)
    expect(tableOf(queries[0].sql)).toBe(table)
    expect(queries[0].params).toEqual([key])
  })
})
