import { prisma } from '@/lib/prisma'
import { TOKEN_CLEANUP_RETENTION_MS } from '@/lib/constants'

export type TokenCleanupResult = {
  loginCodes: number
  passwordResetTokens: number
  adminLoginChallenges: number
}

/** Deletes one-time auth tokens that expired or were used more than TOKEN_CLEANUP_RETENTION_MS ago. */
export async function cleanupExpiredTokens(now: Date): Promise<TokenCleanupResult> {
  const cutoff = new Date(now.getTime() - TOKEN_CLEANUP_RETENTION_MS)
  const where = { OR: [{ expiresAt: { lt: cutoff } }, { usedAt: { lt: cutoff } }] }

  const loginCodes = await prisma.loginCode.deleteMany({ where })
  const passwordResetTokens = await prisma.passwordResetToken.deleteMany({ where })
  const adminLoginChallenges = await prisma.adminLoginChallenge.deleteMany({ where })

  return {
    loginCodes: loginCodes.count,
    passwordResetTokens: passwordResetTokens.count,
    adminLoginChallenges: adminLoginChallenges.count,
  }
}
