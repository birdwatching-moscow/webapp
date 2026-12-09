import type { JWT } from 'next-auth/jwt'
import { prisma } from '@/lib/prisma'
import { createLogger } from '@/lib/logger'

const log = createLogger('auth:session-guard')

/** Tokens minted before the `sessionVersion` column existed carry no claim. */
const LEGACY_SESSION_VERSION = 0

/**
 * Sessions are JWTs, so nothing server-side can be deleted to sign one out.
 * Instead every request re-reads the account: a password reset, block, or
 * deletion bumps `sessionVersion`, and any token carrying an older value is
 * rejected — which also covers regular USER accounts.
 *
 * Returns the (possibly role-refreshed) token, or `null` to end the session —
 * Auth.js then clears the cookie and `auth()` yields `null`.
 */
export async function validateAdminToken(token: JWT): Promise<JWT | null> {
  if (!token.id) return null

  try {
    const user = await prisma.user.findUnique({
      where: { id: token.id },
      select: { sessionVersion: true, blockedAt: true, deletedAt: true, role: true },
    })

    if (
      !user ||
      user.blockedAt !== null ||
      user.deletedAt !== null ||
      user.sessionVersion !== (token.sessionVersion ?? LEGACY_SESSION_VERSION)
    ) {
      return null
    }

    if (user.role === token.role) return token
    // A SUPERADMIN demoted to ADMIN just loses the extra rights. Any other change
    // signs out — a promoted USER must pass the admin password login first.
    return token.role === 'SUPERADMIN' && user.role === 'ADMIN' ? { ...token, role: user.role } : null
  } catch (err) {
    // Fail closed: this check is the only thing enforcing reset / block / delete
    log.error('session check failed, signing out', { err })
    return null
  }
}
