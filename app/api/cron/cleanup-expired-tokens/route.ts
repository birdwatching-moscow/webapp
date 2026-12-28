import { NextResponse } from 'next/server'
import { cleanupExpiredTokens } from '@/lib/jobs/cleanupExpiredTokens'
import { createAppLogger } from '@/lib/appLogger'
import { isAuthorizedCronRequest } from '@/lib/api/cronAuth'
import {
  HTTP_STATUS_INTERNAL_SERVER_ERROR,
  HTTP_STATUS_OK,
  HTTP_STATUS_UNAUTHORIZED,
} from '@/lib/constants'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const log = createAppLogger('cron:cleanup-expired-tokens')

async function handle(req: Request): Promise<NextResponse> {
  const secret = process.env.CRON_SECRET
  if (!secret) {
    log.error('CRON_SECRET is not set — refusing to run')
    return NextResponse.json({ error: 'Not configured' }, { status: HTTP_STATUS_INTERNAL_SERVER_ERROR })
  }
  const authHeader = req.headers.get('authorization')
  if (!isAuthorizedCronRequest(authHeader, secret)) {
    // Warning, not error: a wrong secret should be visible in logs without sending alert emails.
    log.warn('unauthorized expired token cleanup call', { hasAuthHeader: authHeader != null })
    return NextResponse.json({ error: 'Unauthorized' }, { status: HTTP_STATUS_UNAUTHORIZED })
  }

  try {
    const result = await cleanupExpiredTokens(new Date())
    const deleted = result.loginCodes + result.passwordResetTokens + result.adminLoginChallenges
    if (deleted > 0) log.info('expired tokens cleaned up', result)
    return NextResponse.json(result, { status: HTTP_STATUS_OK })
  } catch (err) {
    // Non-2xx so the cron's heartbeat ping (sent only on success) is skipped.
    log.error('expired token cleanup failed', { err })
    return NextResponse.json({ error: 'Internal error' }, { status: HTTP_STATUS_INTERNAL_SERVER_ERROR })
  }
}

export const GET = handle
export const POST = handle
