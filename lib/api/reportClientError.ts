import type { ClientErrorReport } from '@/lib/validation/clientError'

const CLIENT_ERRORS_ENDPOINT = '/api/client-errors'
const MAX_REPORTS_PER_PAGE_LOAD = 3
const DEDUPE_MESSAGE_PREFIX_LENGTH = 100

// Module state = one page load (a full navigation reloads the bundle).
const sentKeys = new Set<string>()
let sentCount = 0

/**
 * Sends a browser error report to our own endpoint. Fire-and-forget: never throws,
 * never retries, sends each error once and at most a few per page load.
 *
 * Uses `fetch` with `keepalive` instead of the Axios layer on purpose — Axios cannot set
 * `keepalive`, which lets the report survive the page being closed. Same-origin, so no CSP change.
 * Callers pass `page` as a constant; this file reads nothing from the page itself.
 */
export const reportClientError = (report: ClientErrorReport): void => {
  const key = `${report.source}:${(report.message ?? '').slice(0, DEDUPE_MESSAGE_PREFIX_LENGTH)}`
  if (sentKeys.has(key) || sentCount >= MAX_REPORTS_PER_PAGE_LOAD) return
  sentKeys.add(key)
  sentCount++

  try {
    fetch(CLIENT_ERRORS_ENDPOINT, {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(report),
    }).catch(() => {})
  } catch {
    // Blocked or unavailable fetch — the report is lost, the page keeps working.
  }
}
