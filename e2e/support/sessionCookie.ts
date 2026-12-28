import { encode } from 'next-auth/jwt'

// The session cookie a real login writes (auth.config.ts jwt callback), for a seeded account. Used by
// auth.setup.ts for the saved states and by tests that need a session of their own. lib/auth/sessionGuard
// checks id, role and sessionVersion against the database, so they must match the row.

type Account = { id: string; email: string; name: string; role: 'USER' | 'ADMIN' | 'SUPERADMIN' }

export type SessionCookie = {
  name: string
  value: string
  domain: string
  path: string
  httpOnly: boolean
  secure: boolean
  sameSite: 'Lax'
}

export async function mintSessionCookie({
  user,
  sessionVersion,
  baseURL,
  secret,
}: {
  user: Account
  sessionVersion: number
  baseURL: string
  secret: string
}): Promise<SessionCookie> {
  if (!secret) throw new Error('AUTH_SECRET is not set (the app and the tests must share it)')
  const url = new URL(baseURL)
  const secure = url.protocol === 'https:'
  const name = secure ? '__Secure-authjs.session-token' : 'authjs.session-token'
  const value = await encode({
    token: { sub: user.id, email: user.email, name: user.name, id: user.id, role: user.role, sessionVersion },
    secret,
    salt: name,
  })
  return { name, value, domain: url.hostname, path: '/', httpOnly: true, secure, sameSite: 'Lax' }
}

/** The session cookie's name on a plain-http (local) target. */
export const SESSION_COOKIE = 'authjs.session-token'

type CookieJar = { cookies(): Promise<{ name: string }[]> }

/** True once the browser context holds a session (on http or https). */
export const hasSession = async (context: CookieJar): Promise<boolean> =>
  (await context.cookies()).some((cookie) => cookie.name.endsWith(SESSION_COOKIE))
