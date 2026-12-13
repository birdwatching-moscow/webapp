// Shared by the k6 scripts and the Node runner. Plain ESM, no k6 imports, so Vitest can test it.

/** Production is never a load-test target, whatever flags are set. */
const PRODUCTION_HOSTS = ['birdwatching.moscow', 'www.birdwatching.moscow']

/** The app on this machine: directly, or from inside the k6 Docker container. */
const LOCAL_HOSTS = ['localhost', '127.0.0.1', 'host.docker.internal']

/** `ci`: correctness only — shared CI runners are too noisy for latency limits */
export const PROFILES = ['smoke', 'load', 'ci']

/** 95% of page responses must be faster than this. */
export const PAGE_P95_MS = 500

/** 95% of checkout responses must be faster than this. */
export const CHECKOUT_P95_MS = 1000

export const isLocalHost = (host) => LOCAL_HOSTS.includes(String(host).toLowerCase())

/**
 * Host of a URL, lower-cased, without credentials, port or trailing dot.
 * A regex instead of `new URL()`: the same code runs inside k6.
 */
export const hostOf = (baseUrl) => {
  const match = /^[a-z][a-z0-9+.-]*:\/\/(?:[^@/?#]*@)?([^/:?#]+)/i.exec(String(baseUrl ?? '').trim())
  return match ? match[1].toLowerCase().replace(/\.$/, '') : null
}

/**
 * Throws when a run would hit production, a blocked host, or would put heavy load on a remote server.
 * @param {{ baseUrl: string, scenario: 'browse' | 'checkout-rush', profile?: string,
 *           allowRemoteLoad?: boolean, blockedHosts?: string[] }} target
 */
export function assertTarget({ baseUrl, scenario, profile = 'smoke', allowRemoteLoad = false, blockedHosts = [] }) {
  if (!baseUrl) throw new Error('BASE_URL is required, e.g. http://host.docker.internal:3000')
  const host = hostOf(baseUrl)
  if (!host) throw new Error(`BASE_URL is not a valid URL: ${baseUrl}`)

  if (PRODUCTION_HOSTS.includes(host)) {
    throw new Error(`Refusing to load-test production (${host}). Use a local app or staging.`)
  }
  if (blockedHosts.map((h) => h.toLowerCase()).includes(host)) {
    throw new Error(`Refusing to load-test ${host}: it is in PERF_BLOCKED_HOSTS (blocked).`)
  }
  if (isLocalHost(host)) return

  if (scenario === 'checkout-rush') {
    throw new Error(`checkout-rush runs only against a local app (localhost / host.docker.internal), not ${host}.`)
  }
  if (profile === 'load' && !allowRemoteLoad) {
    throw new Error(
      `The load profile against ${host} needs PERF_ALLOW_REMOTE_LOAD=1 — staging shares the server with production; ` +
        'use it only before launch.',
    )
  }
}

/** Run settings from k6 `__ENV` or Node `process.env`. */
export function readConfig(env) {
  const profile = env.PROFILE || 'smoke'
  if (!PROFILES.includes(profile)) throw new Error(`PROFILE must be one of ${PROFILES.join(', ')}, got ${profile}`)
  return {
    baseUrl: (env.BASE_URL || '').replace(/\/+$/, ''),
    profile,
    allowRemoteLoad: env.PERF_ALLOW_REMOTE_LOAD === '1',
    blockedHosts: (env.PERF_BLOCKED_HOSTS || '').split(',').map((h) => h.trim()).filter(Boolean),
  }
}

export const BROWSE_PAGES = ['home', 'walks', 'walk', 'expeditions', 'expedition']

/**
 * Browse pass/fail rules.
 * - Every profile: no failed requests or checks, and no skipped walk/expedition page.
 * - Latency (not in `ci`): total time locally; server time (time to first byte) for a remote host,
 *   because total time from the tester's machine is mostly network.
 * @param {string} profile
 * @param {{ remote?: boolean }} [options]
 * @returns {Record<string, string[]>}
 */
export function browseThresholds(profile, { remote = false } = {}) {
  /** @type {Record<string, string[]>} */
  const thresholds = {
    http_req_failed: ['rate<0.01'],
    checks: ['rate>0.99'],
    skipped_detail: ['count<=0'],
  }
  if (profile === 'ci') return thresholds
  const metric = remote ? 'http_req_waiting' : 'http_req_duration'
  for (const page of BROWSE_PAGES) thresholds[`${metric}{page:${page}}`] = [`p(95)<${PAGE_P95_MS}`]
  return thresholds
}

const STATUS_OK = 200
const STATUS_UNAUTHORIZED = 401

/**
 * Why a run should stop before it starts, judged by the home page's answer; null when it can go on.
 * @param {number} status 0 when there was no answer at all
 * @param {boolean} hasCredentials whether basic-auth credentials were sent
 */
export function homeAnswerProblem(status, hasCredentials) {
  if (status === STATUS_OK) return null
  if (status === STATUS_UNAUTHORIZED) {
    return hasCredentials
      ? 'the site rejected the basic-auth credentials (401): check STAGING_USER and STAGING_PASS'
      : 'the site needs basic auth (401): set STAGING_USER and STAGING_PASS'
  }
  if (status === 0) return 'the site is not reachable: check BASE_URL and that the app is running'
  return `the home page answered ${status} instead of 200`
}

/** «exactly n» as two counter thresholds */
const exactly = (n) => [`count>=${n}`, `count<=${n}`]

/**
 * Checkout-rush pass/fail rules; the counts always apply, `ci` drops latency.
 * @returns {Record<string, string[]>}
 */
export function checkoutThresholds({ profile, winners, losers }) {
  /** @type {Record<string, string[]>} */
  const thresholds = {
    checkout_ok: exactly(winners),
    checkout_full: exactly(losers),
    checkout_other: ['count<=0'],
  }
  if (profile !== 'ci') thresholds['http_req_duration{endpoint:checkout}'] = [`p(95)<${CHECKOUT_P95_MS}`]
  return thresholds
}

/**
 * Staging is behind HTTP basic auth. The encoder is passed in: k6 has `encoding.b64encode`, Node has Buffer.
 * @returns {{ Authorization?: string }}
 */
export function basicAuthHeader(user, pass, b64encode) {
  return user && pass ? { Authorization: `Basic ${b64encode(`${user}:${pass}`)}` } : {}
}
