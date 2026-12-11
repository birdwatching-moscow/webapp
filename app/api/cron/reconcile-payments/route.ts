import { NextResponse } from 'next/server'
import { reconcilePayments } from '@/lib/jobs/reconcilePayments'
import { createAppLogger } from '@/lib/appLogger'
import { isAuthorizedCronRequest } from '@/lib/api/cronAuth'
import {
  HTTP_STATUS_INTERNAL_SERVER_ERROR,
  HTTP_STATUS_OK,
  HTTP_STATUS_UNAUTHORIZED,
} from '@/lib/constants'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const log = createAppLogger('cron:reconcile-payments')

async function handle(req: Request): Promise<NextResponse> {
  const secret = process.env.CRON_SECRET
  if (!secret) {
    log.error('CRON_SECRET is not set — refusing to run')
    return NextResponse.json({ error: 'Not configured' }, { status: HTTP_STATUS_INTERNAL_SERVER_ERROR })
  }
  const authHeader = req.headers.get('authorization')
  if (!isAuthorizedCronRequest(authHeader, secret)) {
    // Warning, not error: a wrong secret should be visible in logs without sending alert emails.
    log.warn('unauthorized payment reconciliation call', { hasAuthHeader: authHeader != null })
    return NextResponse.json({ error: 'Unauthorized' }, { status: HTTP_STATUS_UNAUTHORIZED })
  }

  try {
    const result = await reconcilePayments(new Date())
    if ('skipped' in result) return NextResponse.json(result, { status: HTTP_STATUS_OK })

    if (result.checked > 0) log.info('payment reconciliation run', result)
    // Non-2xx when any order failed, so the cron's heartbeat ping (sent only on success) is skipped.
    const status = result.failed > 0 ? HTTP_STATUS_INTERNAL_SERVER_ERROR : HTTP_STATUS_OK
    return NextResponse.json(result, { status })
  } catch (err) {
    log.error('payment reconciliation run failed', { err })
    return NextResponse.json({ error: 'Internal error' }, { status: HTTP_STATUS_INTERNAL_SERVER_ERROR })
  }
}

export const GET = handle
export const POST = handle
