import { describe, it, expect } from 'vitest'
import { assertTestDatabase, plantLoginCode, requestCount } from '@/e2e/support/db'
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
