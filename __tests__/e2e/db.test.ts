import { describe, it, expect } from 'vitest'
import { assertTestDatabase, loginCodeRows, plantExpiredLoginCode, plantLoginCode, requestCount } from '@/e2e/support/db'
import { hashLoginCode } from '@/lib/login-code'
import { LOGIN_CODE_TTL_MS } from '@/lib/constants'
import { recordingPrisma } from '../perf/helpers/recordingPrisma'

// e2e-p1 SC26: the planted code is the app's own hash, and test-side DB access is local only.

const EMAIL = 'e2e-login@example.test'
const NOW = new Date('2026-12-15T12:00:00Z')

describe('plantLoginCode', () => {
  it("replaces the email's unused codes with one row holding the hash of the given code", async () => {
    const { prisma, calls } = recordingPrisma()

    await plantLoginCode(prisma as never, EMAIL, '1234', NOW)

    expect(calls.map(c => `${c.model}.${c.method}`)).toEqual(['loginCode.deleteMany', 'loginCode.create'])
    expect(calls[0].args).toEqual({ where: { email: EMAIL, usedAt: null } })
    expect(calls[1].args).toEqual({
      data: {
        email: EMAIL,
        codeHash: hashLoginCode('1234'),
        attempts: 0,
        expiresAt: new Date(NOW.getTime() + LOGIN_CODE_TTL_MS),
      },
    })
  })
})

// e2e-p4-login SC11: an expired code is a real row whose expiresAt has passed (the app is not told)
describe('plantExpiredLoginCode', () => {
  it("replaces the email's unused codes with the code's hash, already expired", async () => {
    const { prisma, calls } = recordingPrisma()
    const before = Date.now()

    await plantExpiredLoginCode(prisma as never, EMAIL, '1234')

    expect(calls.map(c => `${c.model}.${c.method}`)).toEqual(['loginCode.deleteMany', 'loginCode.create'])
    const data = calls[1].args.data as { email: string; codeHash: string; attempts: number; expiresAt: Date }
    expect(data.email).toBe(EMAIL)
    expect(data.codeHash).toBe(hashLoginCode('1234'))
    expect(data.attempts).toBe(0)
    expect(data.expiresAt.getTime()).toBeLessThan(before)
  })
})

describe('loginCodeRows', () => {
  it("reads every code row of the email, with attempts and times", async () => {
    const queries: { sql: string; params: unknown[] }[] = []
    const row = { codeHash: 'h', attempts: 2, usedAt: null, expiresAt: NOW }
    const db = { query: async (sql: string, params: unknown[] = []) => { queries.push({ sql, params }); return { rows: [row] } } }

    expect(await loginCodeRows(db as never, EMAIL)).toEqual([row])
    expect(queries).toHaveLength(1)
    expect(queries[0].sql).toMatch(/FROM "LoginCode"/)
    expect(queries[0].sql).toMatch(/"attempts"|attempts/)
    expect(queries[0].params).toEqual([EMAIL])
  })
})

describe('assertTestDatabase', () => {
  it.each([
    ['a remote host', 'postgresql://u:p@db.example.com:5432/app'],
    ['no DATABASE_URL', undefined],
  ])('refuses %s', (_name, url) => {
    expect(() => assertTestDatabase(url)).toThrow()
  })

  it('accepts a local database', () => {
    expect(() => assertTestDatabase('postgresql://postgres:postgres@localhost:5432/e2e')).not.toThrow()
  })
})

describe('requestCount', () => {
  it('counts stored requests for the email', async () => {
    const { prisma, calls } = recordingPrisma()

    await requestCount(prisma as never, EMAIL)

    expect(calls).toEqual([{ model: 'request', method: 'count', args: { where: { email: EMAIL } } }])
  })
})
