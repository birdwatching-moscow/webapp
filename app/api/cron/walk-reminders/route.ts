import { timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import { sendWalkReminders } from '@/lib/reminders/sendWalkReminders'
import { createAppLogger } from '@/lib/appLogger'

export const dynamic = 'force-dynamic'

const log = createAppLogger('cron:walk-reminders')
const BEARER_PREFIX = 'Bearer '

const isAuthorized = (header: string | null, secret: string): boolean => {
  if (!header?.startsWith(BEARER_PREFIX)) return false
  const given = Buffer.from(header.slice(BEARER_PREFIX.length))
  const expected = Buffer.from(secret)
  return given.length === expected.length && timingSafeEqual(given, expected)
}

async function handle(req: Request): Promise<NextResponse> {
  const secret = process.env.CRON_SECRET
  if (!secret) {
    log.error('CRON_SECRET is not set — refusing to run')
    return NextResponse.json({ error: 'Not configured' }, { status: 500 })
  }
  const authHeader = req.headers.get('authorization')
  if (!isAuthorized(authHeader, secret)) {
    // Warning, not error: a wrong secret should be visible in logs without sending alert emails.
    log.warn('unauthorized walk reminders call', { hasAuthHeader: authHeader != null })
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const result = await sendWalkReminders(new Date())
    if (result.sent || result.failed) log.info('walk reminders run', result)
    // Non-2xx when any send failed, so the cron's heartbeat ping (sent only on success) is skipped.
    return NextResponse.json(result, { status: result.failed > 0 ? 500 : 200 })
  } catch (err) {
    log.error('walk reminders run failed', { err: String(err) })
    return NextResponse.json({ error: 'Internal error' }, { status: 500 })
  }
}

export const GET = handle
export const POST = handle
