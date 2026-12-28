import { NextResponse } from 'next/server'
import { sendOpenIssuesDigest } from '@/lib/jobs/sendOpenIssuesDigest'
import { createAppLogger } from '@/lib/appLogger'
import { isAuthorizedCronRequest } from '@/lib/api/cronAuth'
import { HTTP_STATUS_INTERNAL_SERVER_ERROR, HTTP_STATUS_OK, HTTP_STATUS_UNAUTHORIZED } from '@/lib/constants'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const log = createAppLogger('cron:open-issues-digest')

async function handle(req: Request): Promise<NextResponse> {
  const secret = process.env.CRON_SECRET
  if (!secret) {
    log.error('CRON_SECRET is not set — refusing to run')
    return NextResponse.json({ error: 'Not configured' }, { status: HTTP_STATUS_INTERNAL_SERVER_ERROR })
  }
  const authHeader = req.headers.get('authorization')
  if (!isAuthorizedCronRequest(authHeader, secret)) {
    // Warning, not error: a wrong secret should be visible in logs without sending alert emails.
    log.warn('unauthorized open issues digest call', { hasAuthHeader: authHeader != null })
    return NextResponse.json({ error: 'Unauthorized' }, { status: HTTP_STATUS_UNAUTHORIZED })
  }

  try {
    const { open, listed, sent, orderIds } = await sendOpenIssuesDigest(new Date())
    if (open > 0 && !sent) {
      // Not configured or refused by Postbox (the mail logger has the details). Warn, not error:
      // the skipped heartbeat ping is the alert. Non-2xx so the cron does not ping it.
      log.warn('open payment issues digest not sent', { open, listed })
      return NextResponse.json({ error: 'Send failed', open, listed }, { status: HTTP_STATUS_INTERNAL_SERVER_ERROR })
    }
    if (sent) log.info('open payment issues digest sent', { open, listed, orderIds })
    return NextResponse.json({ open, listed, sent }, { status: HTTP_STATUS_OK })
  } catch (err) {
    log.error('open issues digest run failed', { err })
    return NextResponse.json({ error: 'Internal error' }, { status: HTTP_STATUS_INTERNAL_SERVER_ERROR })
  }
}

export const GET = handle
export const POST = handle
