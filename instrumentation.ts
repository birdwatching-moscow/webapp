import type { Instrumentation } from 'next'

declare global {
  // eslint-disable-next-line no-var
  var _closeFinishedEventsStarted: boolean | undefined
}

const CLOSE_FINISHED_EVENTS_INTERVAL_MS = 15 * 60 * 1000

export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs' && !global._closeFinishedEventsStarted) {
    global._closeFinishedEventsStarted = true
    // Load the alert recipients from /admin/alerts now, so the first error after a deploy goes to them.
    const { warmAlertRecipients } = await import('@/lib/alertRecipients')
    void warmAlertRecipients()
    const { runCloseFinishedEvents } = await import('@/lib/jobs/closeFinishedEvents')
    void runCloseFinishedEvents()
    setInterval(() => void runCloseFinishedEvents(), CLOSE_FINISHED_EVENTS_INTERVAL_MS)
  }
}

/** Next.js control flow (notFound, redirect, dynamic bailouts) — not failures. */
const IGNORED_DIGESTS = new Set(['NEXT_NOT_FOUND', 'DYNAMIC_SERVER_USAGE', 'BAILOUT_TO_CLIENT_SIDE_RENDERING'])
const IGNORED_DIGEST_PREFIXES = ['NEXT_HTTP_ERROR_FALLBACK;', 'NEXT_REDIRECT;']
const UNKNOWN_ROUTE = 'unknown route'

const digestOf = (error: unknown): string | undefined => {
  if (typeof error !== 'object' || error === null || !('digest' in error)) return undefined
  return typeof error.digest === 'string' ? error.digest : undefined
}

const isControlFlowDigest = (digest: string): boolean =>
  IGNORED_DIGESTS.has(digest) || IGNORED_DIGEST_PREFIXES.some(prefix => digest.startsWith(prefix))

const toError = (value: unknown): Error => {
  if (value instanceof Error) return value
  if (typeof value === 'object' && value !== null) {
    try {
      return new Error(JSON.stringify(value))
    } catch {
      return new Error(Object.prototype.toString.call(value))
    }
  }
  return new Error(String(value))
}

/**
 * Reports errors no route caught to the app logger (alert email + BetterStack).
 * The message names only the route file (`routePath`), so the alert cooldown gives one
 * email per route. Never logs `request.path` (may hold tokens/emails) or headers.
 */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  // Keep the import INSIDE this block (not after an early `!== 'nodejs'` return): Next also bundles
  // this file for non-Node runtimes, and only a direct `=== 'nodejs'` branch lets the bundler drop
  // appLogger → Prisma (node:os, node:crypto) from those bundles.
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const digest = digestOf(error)
    if (digest !== undefined && isControlFlowDigest(digest)) return

    try {
      const { createAppLogger } = await import('@/lib/appLogger')
      createAppLogger('request-error').error(`unhandled server error in ${context.routePath || UNKNOWN_ROUTE}`, {
        method: request.method,
        routeType: context.routeType,
        routerKind: context.routerKind,
        ...(digest !== undefined && { digest }),
        err: toError(error),
      })
    } catch (logError) {
      // Next already logs the original error; never let reporting fail the request further.
      console.error('[instrumentation] reporting a request error failed:', logError)
    }
  }
}
