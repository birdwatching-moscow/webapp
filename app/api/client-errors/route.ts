import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { env } from '@/lib/env'
import { createAppLogger } from '@/lib/appLogger'
import { withRateLimit } from '@/lib/api/withRateLimit'
import { HTTP_STATUS_NO_CONTENT, HTTP_STATUS_PAYLOAD_TOO_LARGE } from '@/lib/constants'
import {
  CLIENT_ERROR_MAX_BODY_BYTES,
  CLIENT_ERROR_MAX_LENGTH,
  SUPPORT_REFERENCE_PATTERN,
  clientErrorSchema,
  redactClientText,
  type ClientErrorReport,
} from '@/lib/validation/clientError'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const log = createAppLogger('client-error')

const noContent = () => new NextResponse(null, { status: HTTP_STATUS_NO_CONTENT })
const payloadTooLarge = () => new NextResponse(null, { status: HTTP_STATUS_PAYLOAD_TOO_LARGE })

/** A present Origin must be our own; a missing one (some browsers on same-origin POST) is allowed. */
const isForeignOrigin = (req: Request): boolean => {
  const origin = req.headers.get('origin')
  if (!origin) return false
  try {
    return new URL(origin).origin !== new URL(env.APP_URL).origin
  } catch {
    return true
  }
}

/** Body text, or null when it is over the size cap (with or without Content-Length). */
const readCappedBody = async (req: Request): Promise<string | null> => {
  const declared = Number(req.headers.get('content-length'))
  if (declared > CLIENT_ERROR_MAX_BODY_BYTES) return null
  const text = await req.text()
  return Buffer.byteLength(text) > CLIENT_ERROR_MAX_BODY_BYTES ? null : text
}

const parseReport = (text: string): ClientErrorReport | null => {
  try {
    const parsed = clientErrorSchema.safeParse(JSON.parse(text))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

const isSignedIn = async (): Promise<boolean> => {
  try {
    return Boolean((await auth())?.user)
  } catch {
    return false
  }
}

/** Only redacted, truncated fields — never headers (except the user agent), URL, IP or the user. */
const buildContext = (report: ClientErrorReport, userAgent: string | null) => ({
  page: report.page,
  source: report.source,
  ...(report.message !== undefined && { errorMessage: redactClientText(report.message, CLIENT_ERROR_MAX_LENGTH.message) }),
  ...(report.stack !== undefined && { stack: redactClientText(report.stack, CLIENT_ERROR_MAX_LENGTH.stack) }),
  ...(report.detail !== undefined && { detail: redactClientText(report.detail, CLIENT_ERROR_MAX_LENGTH.detail) }),
  ...(report.errorRef !== undefined && SUPPORT_REFERENCE_PATTERN.test(report.errorRef) && { errorRef: report.errorRef }),
  ...(userAgent && { userAgent: userAgent.slice(0, CLIENT_ERROR_MAX_LENGTH.userAgent) }),
})

/**
 * Public sink for browser errors on the login and checkout pages. Always answers without a body
 * and never says what was wrong with a report. Only a signed-in buyer's payment widget failure
 * is logged at error (alert email); the level is never taken from the client.
 */
async function handlePost(req: Request): Promise<Response> {
  try {
    if (isForeignOrigin(req)) return noContent()

    const text = await readCappedBody(req)
    if (text === null) return payloadTooLarge()

    const report = parseReport(text)
    if (!report) return noContent()

    const context = buildContext(report, req.headers.get('user-agent'))
    if (report.source === 'checkout-widget' && (await isSignedIn())) {
      log.error('checkout widget failed', context)
    } else {
      log.warn(`client error on ${report.page}`, context)
    }
  } catch {
    // Reporting must never fail the caller.
  }
  return noContent()
}

export const POST = withRateLimit('clientError', handlePost)
