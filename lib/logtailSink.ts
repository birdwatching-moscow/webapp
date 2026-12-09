import { type LogSink, type LogRecord } from '@/lib/logger'

/** A rejected send is written to the server log at most this often, not once per log line. */
const FAILURE_REPORT_COOLDOWN_MS = 5 * 60 * 1000

/** `s123.eu-nbg-2.betterstackdata.com`, with or without scheme / trailing slash → full https URL. */
const toIngestUrl = (host: string): string =>
  `https://${host.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '')}`

/**
 * Ships every log record to a BetterStack (Logtail) source. Each source has its own ingesting host
 * (BetterStack → Telemetry → Sources → the source → Ingesting host), set as LOGTAIL_INGESTING_HOST.
 * Failures go to console.error directly — never through the logger, which would loop back here.
 */
export const createLogtailSink = (): LogSink | null => {
  const token = process.env.LOGTAIL_TOKEN
  if (!token) return null

  const host = process.env.LOGTAIL_INGESTING_HOST
  if (!host?.trim()) {
    console.warn('[logtail] LOGTAIL_TOKEN is set but LOGTAIL_INGESTING_HOST is not — logs are NOT shipped to BetterStack')
    return null
  }

  const url = toIngestUrl(host)
  const environment = process.env.APP_ENV ?? process.env.NODE_ENV ?? 'development'
  let lastFailureReportedAt = 0

  const reportFailure = (reason: string) => {
    const now = Date.now()
    if (now - lastFailureReportedAt < FAILURE_REPORT_COOLDOWN_MS) return
    lastFailureReportedAt = now
    console.error(`[logtail] sending logs to ${url} failed: ${reason}`)
  }

  return (record: LogRecord, _line: string) => {
    const { time, level, scope, msg, ...rest } = record
    const payload = { dt: time, level, message: msg, scope, environment, ...rest }

    fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
      .then(res => {
        if (!res.ok) reportFailure(`HTTP ${res.status}`)
      })
      .catch((err: unknown) => reportFailure(err instanceof Error ? err.message : String(err)))
  }
}
