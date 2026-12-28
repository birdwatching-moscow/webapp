// @vitest-environment node
// jose (Auth.js JWT) rejects jsdom's Uint8Array from another realm.
import { describe, it, expect } from 'vitest'
import { decode } from 'next-auth/jwt'
import { mintSessionCookie } from '@/e2e/support/sessionCookie'

// e2e-p3 SC13: one helper builds every test session (auth.setup and the in-test ones), with the claims
// sessionGuard checks against the database.

const SECRET = 'test-secret-0123456789abcdef0123456789'
const USER = { id: 'e2e00000-0000-4000-8000-000000000001', email: 'u@example.test', name: 'U', role: 'USER' as const }

describe('mintSessionCookie', () => {
  it('uses the secure cookie name over https', async () => {
    const cookie = await mintSessionCookie({ user: USER, sessionVersion: 0, baseURL: 'https://staging.example', secret: SECRET })
    expect(cookie.name).toBe('__Secure-authjs.session-token')
    expect(cookie.secure).toBe(true)
    expect(cookie.domain).toBe('staging.example')
  })

  it('uses the plain cookie name over http', async () => {
    const cookie = await mintSessionCookie({ user: USER, sessionVersion: 0, baseURL: 'http://localhost:3100', secret: SECRET })
    expect(cookie.name).toBe('authjs.session-token')
    expect(cookie.secure).toBe(false)
    expect(cookie.domain).toBe('localhost')
  })

  it('carries the id, role and session version a real login writes', async () => {
    const cookie = await mintSessionCookie({ user: { ...USER, role: 'SUPERADMIN' }, sessionVersion: 3, baseURL: 'http://localhost:3100', secret: SECRET })
    const token = await decode({ token: cookie.value, secret: SECRET, salt: cookie.name })

    expect(token).toMatchObject({ sub: USER.id, id: USER.id, email: USER.email, role: 'SUPERADMIN', sessionVersion: 3 })
  })
})
